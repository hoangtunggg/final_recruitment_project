import asyncio, base64, hashlib, json, logging, os, sys, uuid
from contextlib import asynccontextmanager
from pathlib import Path
import httpx, jwt
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from psycopg_pool import AsyncConnectionPool
import redis.asyncio as aioredis

sys.path.insert(0, "/app/matcher")
import e5_server as matcher
from e5_requirements import extract_atomic_requirements, extract_evidence_chunks

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format='{"level":"%(levelname)s","service":"matching-service","message":"%(message)s"}')
log = logging.getLogger("matching-service")
pool = AsyncConnectionPool(os.environ["DATABASE_URL"], min_size=0, max_size=int(os.getenv("DB_POOL_MAX", "4")), open=False)
requests_total = Counter("jobportal_matching_requests_total", "Requests", ["method", "path", "status"])
latency = Histogram("jobportal_matching_duration_seconds", "Latency", ["path"])

def quality_ready(): return matcher.MODEL is not None and matcher.quality_passed()
def user_from(header):
    if not header or not header.startswith("Bearer "): raise HTTPException(401, "Authentication required")
    try: return jwt.decode(header[7:], os.environ["JWT_SECRET"], algorithms=["HS256"])
    except jwt.PyJWTError: raise HTTPException(401, "Invalid or expired token")
def calibration_fingerprint():
    try: return hashlib.sha256(matcher.CALIBRATION_PATH.read_bytes()).hexdigest()
    except OSError: return "no-calibration"
def model_name():
    base=os.getenv("CVJD_MODEL_VERSION", "experimental-v1")
    return f"{base}-{matcher.SCORING_VERSION}-{calibration_fingerprint()[:12]}"[:128]
def vector_literal(values): return "[" + ",".join(f"{float(x):.8g}" for x in values) + "]"

@asynccontextmanager
async def lifespan(_app):
    await pool.open()
    worker = asyncio.create_task(event_worker()) if os.getenv("REDIS_URL") else None
    yield
    if worker:
        worker.cancel()
        await asyncio.gather(worker, return_exceptions=True)
    await pool.close()

app = FastAPI(title="HireReady matching service", docs_url=None, redoc_url=None, lifespan=lifespan)

async def event_worker():
    redis=aioredis.from_url(os.environ["REDIS_URL"],decode_responses=True)
    stream=os.getenv("EVENT_STREAM","jobportal.events.v1");group="matching-service.v1"
    try:
        try: await redis.xgroup_create(stream,group,id="0",mkstream=True)
        except Exception as exc:
            if "BUSYGROUP" not in str(exc): raise
        while True:
            batches=await redis.xreadgroup(group,"matching-service",{stream:">"},count=20,block=2000)
            for _,messages in batches:
                for message_id,event in messages:
                    try:
                        async with pool.connection() as conn:
                            processed = await (await conn.execute("SELECT 1 FROM processed_events WHERE event_id=%s",(event["id"],))).fetchone()
                            if not processed:
                                payload=json.loads(event["payload"]);kind=event["type"].split(".")[0]
                                if event["type"] in {"job.updated","job.deleted","resume.updated","resume.deleted"}:
                                    entity_id=payload.get(f"{kind}Id") or payload.get("id")
                                    if entity_id:
                                        await conn.execute("UPDATE embeddings SET invalidated_at=now() WHERE entity_type=%s AND entity_id=%s AND invalidated_at IS NULL",(kind,entity_id))
                                        await conn.execute("UPDATE e5_embeddings SET invalidated_at=now() WHERE entity_type=%s AND entity_id=%s AND invalidated_at IS NULL",(kind,entity_id))
                                        await conn.execute("UPDATE e5_embedding_parts SET invalidated_at=now() WHERE entity_type=%s AND entity_id=%s AND invalidated_at IS NULL",(kind,entity_id))
                                await conn.execute("INSERT INTO processed_events(event_id,event_type) VALUES(%s,%s) ON CONFLICT DO NOTHING",(event["id"],event["type"]))
                        await redis.xack(stream,group,message_id)
                    except Exception as exc: log.error("event handling failed: %s",exc)
    finally: await redis.aclose()

@app.middleware("http")
async def request_context(request: Request, call_next):
    request.state.request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    with latency.labels(request.url.path).time():
        try: response = await call_next(request)
        except Exception as exc: log.exception("request failed"); response = JSONResponse({"success":False,"error":"Server error","requestId":request.state.request_id},500)
    response.headers["x-request-id"] = request.state.request_id
    requests_total.labels(request.method, request.url.path, response.status_code).inc()
    return response

@app.get("/health")
async def health():
    async with pool.connection() as conn: await conn.execute("SELECT 1")
    return {"status":"healthy","service":"matching-service","modelLoaded":matcher.MODEL is not None}

@app.get("/ready")
async def ready():
    if not quality_ready(): raise HTTPException(503,"Validated local artifacts unavailable")
    return {"status":"ready","service":"matching-service","modelVersion":model_name()}

@app.get("/metrics")
async def metrics(): return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

async def service_get(url, token=None, internal=False):
    headers={}
    if token: headers["authorization"]=token
    if internal: headers["x-internal-service-token"]=os.environ["INTERNAL_SERVICE_TOKEN"]
    async with httpx.AsyncClient(timeout=10) as client: response=await client.get(url,headers=headers)
    if response.status_code==404: raise HTTPException(404,"Source entity not found")
    if not response.is_success: raise HTTPException(503,"Domain service unavailable")
    return response.json()["data"]

def encode(text, kind):
    value, metadata = matcher.encode_document(text, kind)
    if value.shape[0] != 384: raise RuntimeError(f"Unexpected encoder output: {value.shape}")
    return value, metadata

async def model_version(conn):
    model_dir=Path(os.getenv("E5_MODEL_DIR","/app/artifacts-e5/model"))
    metadata=json.loads((model_dir/"artifact_manifest.json").read_text()) if (model_dir/"artifact_manifest.json").is_file() else {"base_revision":matcher.MODEL_REVISION}
    metadata.update({"preprocessing_version":matcher.PREPROCESSING_VERSION,"chunking_version":matcher.CHUNKING_VERSION,
                     "scoring_version":matcher.SCORING_VERSION,"calibration_sha256":calibration_fingerprint()})
    artifact_hash=metadata.get("model_sha256",matcher.MODEL_SHA256)
    row=await conn.execute("INSERT INTO model_versions(name,architecture,vector_dimensions,metadata,quality_gate_passed,artifact_hash) VALUES(%s,'multilingual_e5_small',384,%s,%s,%s) ON CONFLICT(name) DO UPDATE SET metadata=excluded.metadata,quality_gate_passed=excluded.quality_gate_passed,artifact_hash=excluded.artifact_hash RETURNING id",(model_name(),json.dumps(metadata),matcher.quality_passed(),artifact_hash))
    return (await row.fetchone())[0]

async def save_embedding(conn,kind,entity_id,owner,content_hash,value,metadata):
    version=await model_version(conn)
    await conn.execute("UPDATE e5_embeddings SET invalidated_at=now() WHERE entity_type=%s AND entity_id=%s AND model_version_id=%s AND content_hash<>%s AND invalidated_at IS NULL",(kind,entity_id,version,content_hash))
    await conn.execute("INSERT INTO e5_embeddings(entity_type,entity_id,owner_user_id,model_version_id,content_hash,embedding,metadata) VALUES(%s,%s,%s,%s,%s,%s::vector,%s) ON CONFLICT DO NOTHING",(kind,entity_id,owner,version,content_hash,vector_literal(value),json.dumps(metadata)))
    return version

async def save_embedding_parts(conn,kind,entity_id,owner,document_hash,part_type,role,parts):
    if not parts: return
    version=await model_version(conn)
    await conn.execute("UPDATE e5_embedding_parts SET invalidated_at=now() WHERE entity_type=%s AND entity_id=%s AND part_type=%s AND model_version_id=%s AND document_hash<>%s AND invalidated_at IS NULL",(kind,entity_id,part_type,version,document_hash))
    texts=[f"{role}: {part['text']}" for part in parts]
    vectors=matcher.encode_texts(texts)
    for ordinal,(part,value) in enumerate(zip(parts,vectors)):
        content_hash=hashlib.sha256(part["text"].encode()).hexdigest()
        metadata={key:value for key,value in part.items() if key!="text"}
        await conn.execute("INSERT INTO e5_embedding_parts(entity_type,entity_id,owner_user_id,part_type,embedding_role,ordinal,model_version_id,document_hash,content_hash,embedding,metadata) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::vector,%s) ON CONFLICT DO NOTHING",(kind,entity_id,owner,part_type,role,ordinal,version,document_hash,content_hash,vector_literal(value),json.dumps(metadata)))

@app.post("/api/matches/jobs/{job_id}/resumes/{resume_id}")
async def match(job_id:str,resume_id:str,authorization:str=Header(None)):
    user=user_from(authorization)
    if user.get("role")!="jobseeker": raise HTTPException(403,"Insufficient permissions")
    if not quality_ready() or os.getenv("CVJD_MATCHING_ENABLED","false")!="true": raise HTTPException(503,"Experimental analysis is unavailable")
    try: uuid.UUID(job_id); uuid.UUID(resume_id)
    except ValueError: raise HTTPException(400,"Invalid job or CV ID")
    job,resume=await __import__("asyncio").gather(service_get(f'{os.getenv("JOB_SERVICE_URL","http://job-service:3000")}/api/jobs/{job_id}',authorization),service_get(f'{os.getenv("RESUME_SERVICE_URL","http://resume-service:3000")}/api/resumes/internal/{resume_id}/content',internal=True))
    if resume["userId"]!=user["id"]: raise HTTPException(404,"CV not found")
    raw=base64.b64decode(resume["fileBase64"],validate=True);cv=matcher.extract(raw,resume["mimeType"])
    job_text=matcher.job_text(job)
    input_hash=hashlib.sha256(raw+json.dumps(job,sort_keys=True).encode()).hexdigest()
    async with pool.connection() as conn:
        version=await model_version(conn)
        cached=await (await conn.execute("SELECT result FROM match_results WHERE user_id=%s AND resume_id=%s AND job_id=%s AND model_version_id=%s AND input_hash=%s",(user["id"],resume_id,job_id,version,input_hash))).fetchone()
        if cached: return {"success":True,"data":cached[0],"cached":True}
    result=matcher.analyze(cv,job)
    async with pool.connection() as conn:
        cv_vector,cv_meta=encode(cv,"query");jd_vector,jd_meta=encode(job_text,"passage")
        version=await save_embedding(conn,"resume",resume_id,user["id"],resume["contentHash"],cv_vector,{"mimeType":resume["mimeType"],"chunking":cv_meta})
        job_hash=hashlib.sha256(job_text.encode()).hexdigest()
        await save_embedding(conn,"job",job_id,None,job_hash,jd_vector,{"status":job.get("status"),"chunking":jd_meta})
        requirements=extract_atomic_requirements(job)
        evidence=[{"text":item.text,"start":item.start,"end":item.end,"section":item.section,
                   "contentHash":item.content_hash} for item in extract_evidence_chunks(cv)]
        await save_embedding_parts(conn,"job",job_id,None,job_hash,"requirement","query",requirements)
        await save_embedding_parts(conn,"resume",resume_id,user["id"],resume["contentHash"],"evidence","passage",evidence)
        await conn.execute("INSERT INTO match_results(user_id,resume_id,job_id,model_version_id,input_hash,result) VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(user_id,resume_id,job_id,model_version_id,input_hash) DO UPDATE SET result=excluded.result,created_at=now()",(user["id"],resume_id,job_id,version,input_hash,json.dumps(result)))
    return {"success":True,"data":result}

@app.get("/api/matches/resumes/{resume_id}/top-jobs")
async def top_jobs(resume_id:str,k:int=10,authorization:str=Header(None)):
    user=user_from(authorization)
    if not quality_ready(): raise HTTPException(503,"Validated local artifacts unavailable")
    k=max(1,min(k,50))
    async with pool.connection() as conn:
        query=await conn.execute("SELECT embedding,model_version_id FROM e5_embeddings WHERE entity_type='resume' AND entity_id=%s AND owner_user_id=%s AND invalidated_at IS NULL ORDER BY embedded_at DESC LIMIT 1",(resume_id,user["id"])); source=await query.fetchone()
        if not source: raise HTTPException(404,"Resume embedding not found; run an authorized match first")
        rows=await conn.execute("SELECT entity_id,1-(embedding <=> %s::vector) similarity,metadata FROM e5_embeddings WHERE entity_type='job' AND model_version_id=%s AND invalidated_at IS NULL ORDER BY embedding <=> %s::vector LIMIT %s",(str(source[0]),source[1],str(source[0]),k))
        data=[{"jobId":str(r[0]),"cosineSimilarity":float(r[1]),"metadata":r[2]} async for r in rows]
    return {"success":True,"data":data,"warning":"Experimental cosine retrieval; not a hiring recommendation."}
