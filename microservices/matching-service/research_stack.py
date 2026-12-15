"""Fictional-fixture integration harness reusing the frozen Matching service helpers."""
import asyncio
import hashlib
import json
import os
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import UUID

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'ml-service'))
import jwt
import redis.asyncio as redis
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import HTMLResponse
from starlette.concurrency import run_in_threadpool
import e5_server  # Resolve frozen workspace implementation before legacy image /app/matcher path.
import app as storage
from research_demo import FIXTURES, JD, matcher
from e5_requirements import extract_atomic_requirements, extract_evidence_chunks

UID1='00000000-0000-4000-8000-000000000001'
UID2='00000000-0000-4000-8000-000000000002'
EMP1='00000000-0000-4000-8000-000000000003'
EMP2='00000000-0000-4000-8000-000000000004'
JOB='00000000-0000-4000-8000-000000000010'
IDS={name:f'00000000-0000-4000-8000-{i:012d}' for i,name in enumerate(FIXTURES,20)}
ACTORS={'candidate':(UID1,'jobseeker'),'other-candidate':(UID2,'jobseeker'),
        'employer':(EMP1,'employer'),'other-employer':(EMP2,'employer')}
client=redis.from_url(os.environ['REDIS_URL'],decode_responses=True)
HTTP_SLOT=asyncio.Semaphore(1)
IN_FLIGHT=0
VERSION='research-t0-'+hashlib.sha256((matcher.SCORING_VERSION+storage.calibration_fingerprint()).encode()).hexdigest()[:20]


def guard():
    if os.getenv('CVJD_RESEARCH_DEMO_ENABLED')!='true' or os.getenv('CVJD_MATCHING_ENABLED','false')!='false':
        raise HTTPException(503,'Isolated research configuration required')


def user(header):
    guard()
    value=storage.user_from(header)
    if (value.get('id'),value.get('role')) not in ACTORS.values() or value.get('scope')!='fictional-research':
        raise HTTPException(403,'Research scope required')
    return value


@asynccontextmanager
async def lifespan(_):
    guard()
    await storage.pool.open()
    worker=asyncio.create_task(event_supervisor())
    try:yield
    finally:
        worker.cancel();await asyncio.gather(worker,return_exceptions=True)
        await storage.pool.close();await client.aclose()


async def event_supervisor():
    while True:
        try:await storage.event_worker()
        except asyncio.CancelledError:raise
        except Exception:
            # Restart only the disposable research subscriber after dependency recovery.
            await asyncio.sleep(.25)


app=FastAPI(title='Isolated T0 research stack',lifespan=lifespan)


@app.get('/health')
async def health():return {'service':'research-matching','modelLoaded':matcher.MODEL is not None}


@app.get('/ready')
async def ready():
    guard()
    if matcher.MODEL is None:raise HTTPException(503,'Model unavailable')
    try:
        await client.ping()
        async with storage.pool.connection(timeout=2) as conn:
            await conn.execute("SELECT '[1,0]'::vector <=> '[1,0]'::vector")
    except Exception:raise HTTPException(503,'Research dependency unavailable')
    return {'ready':True,'productionEligible':False,'version':VERSION}


@app.post('/research/session/{actor}')
async def session(actor:str):
    guard()
    if actor not in ACTORS:raise HTTPException(404,'Unknown fictional actor')
    uid,role=ACTORS[actor]
    return {'token':jwt.encode({'id':uid,'role':role,'scope':'fictional-research','exp':int(time.time())+3600},os.environ['JWT_SECRET'],algorithm='HS256'),
            'notice':'Public fictional sessions on isolated loopback stack only; no production identity.'}


async def analyze(fixture_id,principal,use_cache=True):
    global IN_FLIGHT
    if IN_FLIGHT>=4:raise HTTPException(429,'Research queue full')
    IN_FLIGHT+=1
    acquired=False
    try:
        try:await asyncio.wait_for(HTTP_SLOT.acquire(),timeout=2)
        except asyncio.TimeoutError:raise HTTPException(429,'Research queue wait exceeded')
        acquired=True
        return await analyze_serial(fixture_id,principal,use_cache)
    finally:
        if acquired:HTTP_SLOT.release()
        IN_FLIGHT-=1


async def analyze_serial(fixture_id,principal,use_cache=True):
    if fixture_id not in FIXTURES:raise HTTPException(404,'Fictional CV unavailable')
    if principal['role']=='jobseeker' and principal['id']!=UID1:raise HTTPException(404,'CV unavailable')
    if principal['role']=='employer' and principal['id']!=EMP1:raise HTTPException(404,'Job unavailable')
    if principal['role'] not in ('employer','jobseeker'):raise HTTPException(403,'Role unavailable')
    cv=FIXTURES[fixture_id];text=matcher.job_text(JD)
    content=hashlib.sha256((cv+json.dumps(JD,sort_keys=True)).encode()).hexdigest()
    cache_key=f'research:{VERSION}:{principal["id"]}:{fixture_id}:{content}'
    try:
        cached=await client.get(cache_key) if use_cache else None
        if cached:return {'cached':True,'cacheLayer':'redis','data':json.loads(cached)}
        result=await run_in_threadpool(matcher.analyze,cv,JD)
        cv_vector,cv_meta=await run_in_threadpool(storage.encode,cv,'query')
        jd_vector,jd_meta=await run_in_threadpool(storage.encode,text,'passage')
        async with storage.pool.connection(timeout=2) as conn:
            version=await storage.save_embedding(conn,'resume',IDS[fixture_id],UID1,hashlib.sha256(cv.encode()).hexdigest(),cv_vector,{'fictional':True,'coverage':cv_meta})
            await storage.save_embedding(conn,'job',JOB,EMP1,hashlib.sha256(text.encode()).hexdigest(),jd_vector,{'fictional':True,'coverage':jd_meta})
            await storage.save_embedding_parts(conn,'job',JOB,EMP1,content,'requirement','query',extract_atomic_requirements(JD))
            await storage.save_embedding_parts(conn,'resume',IDS[fixture_id],UID1,content,'evidence','passage',
                [{'text':p.text,'start':p.start,'end':p.end,'section':p.section} for p in extract_evidence_chunks(cv)])
            # A recomputed identical fixture can legitimately follow an invalidation event.
            await conn.execute('UPDATE e5_embeddings SET invalidated_at=NULL WHERE entity_id=%s AND model_version_id=%s AND content_hash=%s',
                (IDS[fixture_id],version,hashlib.sha256(cv.encode()).hexdigest()))
            await conn.execute('UPDATE e5_embedding_parts SET invalidated_at=NULL WHERE entity_id=%s AND model_version_id=%s AND document_hash=%s',
                (IDS[fixture_id],version,content))
            await conn.execute('INSERT INTO match_results(user_id,resume_id,job_id,model_version_id,input_hash,result) VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(user_id,resume_id,job_id,model_version_id,input_hash) DO UPDATE SET result=excluded.result',
                (principal['id'],IDS[fixture_id],JOB,version,content,json.dumps(result)))
        # Interpretation preserves scorer statuses and predictions exactly.
        confirmed=[p for p in result['required'] if p['status']=='contradicted']
        unknown=[p for p in result['required'] if p['status']=='unverified']
        payload={'fixtureId':fixture_id,'result':result,'confirmedMissing':confirmed,'insufficientEvidence':unknown,
                 'researchModelVersion':VERSION,'hiringProbability':False,'automaticRejection':False,'fictional':True}
        if use_cache:await client.set(cache_key,json.dumps(payload),ex=3600)
        return {'cached':False,'cacheLayer':'none','data':payload}
    except HTTPException:raise
    except Exception:raise HTTPException(503,'Research dependency or inference unavailable')


@app.get('/research/matches/{fixture_id}')
async def match(fixture_id:str,cache:bool=True,authorization:str=Header(None)):
    principal=user(authorization)
    if principal['role']!='jobseeker':raise HTTPException(403,'Candidate role required')
    return await analyze(fixture_id,principal,cache)


@app.get('/research/jobs/{job_id}/ranking')
async def rank(job_id:str,authorization:str=Header(None)):
    principal=user(authorization)
    if principal['role']!='employer':raise HTTPException(403,'Employer role required')
    if job_id!=JOB or principal['id']!=EMP1:raise HTTPException(404,'Job unavailable')
    values=[await analyze(f,principal) for f in FIXTURES]
    return {'candidates':sorted(values,key=lambda x:(-x['data']['result']['overallScore'],x['data']['fixtureId'])),
            'automaticRejection':False,'warning':'Fictional research ranking; human decision support only.'}


@app.post('/research/admin/cache/reset')
async def reset(disable_embeddings:bool=False,authorization:str=Header(None)):
    principal=user(authorization)
    if principal['id']!=EMP1:raise HTTPException(403,'Fictional administrator required')
    keys=[k async for k in client.scan_iter(f'research:{VERSION}:*')]
    if keys:await client.delete(*keys)
    with matcher.MODEL._cache_lock:
        matcher.MODEL._embedding_cache.clear()
        matcher.MODEL.cache_size=0 if disable_embeddings else 4096
    return {'redisRemoved':len(keys),'embeddingCacheCleared':True,'embeddingCacheEnabled':not disable_embeddings}


@app.post('/research/admin/invalidate/{fixture_id}')
async def invalidate(fixture_id:str,authorization:str=Header(None)):
    principal=user(authorization)
    if principal['id']!=EMP1:raise HTTPException(403,'Fictional administrator required')
    if fixture_id not in IDS:raise HTTPException(404,'Unknown fixture')
    await reset(False,authorization)
    import uuid
    event_id=str(uuid.uuid4())
    await client.xadd('jobportal.events.v1',{'id':event_id,'type':'resume.updated','payload':json.dumps({'resumeId':IDS[fixture_id]})})
    return {'eventId':event_id}


@app.get('/',response_class=HTMLResponse)
async def index():
    guard()
    return (Path(__file__).with_name('research_stack.html')).read_text()
