"""Isolated local product adapter. Frozen scorer and production gates remain unchanged."""
import asyncio
import base64
import contextvars
import hashlib
import json
import io
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'ml-service'))
import e5_server as matcher
import app as storage
import redis.asyncio as redis
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from docx import Document
import httpx
from starlette.concurrency import run_in_threadpool

MEMO = contextvars.ContextVar('product_embedding_memo', default=None)
original_encode = matcher.MODEL.encode_texts if matcher.MODEL else None


def ordered_encode(texts, batch_size=4):
    values = list(texts)
    memo = MEMO.get()
    key = (batch_size, tuple(hashlib.sha256(t.encode()).hexdigest() for t in values))
    if memo is None or not values:
        return original_encode(values, batch_size)
    if key not in memo:
        memo[key] = original_encode(values, batch_size)
    return memo[key]


if matcher.MODEL:
    matcher.MODEL.encode_texts = ordered_encode
slot = asyncio.Semaphore(1)
cache = redis.from_url(os.environ['REDIS_URL'], decode_responses=True)


def guard():
    if (os.getenv('CVJD_PRODUCT_DEMO_ENABLED') != 'true'
            or os.getenv('CVJD_MATCHING_ENABLED', 'false') != 'false'
            or os.getenv('DEPLOYMENT_SCOPE') != 'isolated-fictional-local'):
        raise HTTPException(503, 'Local fictional demo only; production matching remains disabled')
    if matcher.MODEL is None:
        raise HTTPException(503, 'Local model unavailable')


async def principal(header, role):
    guard()
    user = storage.user_from(header)
    async with httpx.AsyncClient(timeout=5) as client:
        try:
            response = await client.get(f"{os.getenv('IDENTITY_SERVICE_URL', 'http://identity-service:3000')}/api/auth/me", headers={'authorization': header})
        except httpx.HTTPError:
            raise HTTPException(503, 'Account verification unavailable')
    if response.status_code in (401, 403):
        raise HTTPException(response.status_code, 'Account inactive or session changed')
    if not response.is_success:
        raise HTTPException(503, 'Account verification unavailable')
    if user.get('role') != role:
        raise HTTPException(403, 'Insufficient permissions')
    return user


def valid_id(value):
    try:
        return str(UUID(value))
    except (ValueError, TypeError):
        raise HTTPException(400, 'Invalid ID')


async def event_supervisor():
    while True:
        try:
            await storage.event_worker()
        except asyncio.CancelledError:
            raise
        except Exception:
            await asyncio.sleep(1)


@asynccontextmanager
async def lifespan(_):
    guard()
    await storage.pool.open()
    worker = asyncio.create_task(event_supervisor())
    try:
        yield
    finally:
        worker.cancel()
        await asyncio.gather(worker, return_exceptions=True)
        await storage.pool.close()
        await cache.aclose()


app = FastAPI(title='Local product matching', lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=['http://localhost:5173', 'http://127.0.0.1:5173'],
    allow_methods=['GET', 'POST'], allow_headers=['Authorization', 'Content-Type'], allow_credentials=False)


@app.middleware('http')
async def private_response(request, call_next):
    response = await call_next(request)
    response.headers['Cache-Control'] = 'private, no-store'
    return response


@app.get('/health')
async def health():
    guard()
    async with storage.pool.connection() as conn:
        await conn.execute('SELECT 1')
    await cache.ping()
    return {'status': 'healthy', 'scope': 'isolated-fictional-local', 'productionMatchingEnabled': False}


async def source_job(job_id, authorization):
    return await storage.service_get(f"{os.environ['JOB_SERVICE_URL']}/api/jobs/{valid_id(job_id)}", authorization)


async def compute(job, resume, owner, audience):
    # Source services are consulted before any cache hit: deleted/changed CVs cannot reuse stale scores.
    try:
        raw = base64.b64decode(resume['fileBase64'], validate=True)
    except (ValueError, KeyError):
        raise HTTPException(422, 'Malformed CV content')
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(413, 'CV exceeds 5 MB')
    digest = hashlib.sha256(raw + json.dumps(job, sort_keys=True).encode()).hexdigest()
    key = f'product:{audience}:{owner}:{storage.model_name()}:{digest}'
    try:
        await asyncio.wait_for(slot.acquire(), timeout=2)
    except asyncio.TimeoutError:
        raise HTTPException(503, 'Matching busy; please retry shortly')
    token = MEMO.set({})
    try:
        async with storage.pool.connection() as conn:
            version = await storage.model_version(conn)
            row = await (await conn.execute('SELECT result FROM match_results WHERE user_id=%s AND resume_id=%s AND job_id=%s AND model_version_id=%s AND input_hash=%s',
                (owner, resume['id'], job['id'], version, digest))).fetchone()
        if row:
            # Redis contains only cache markers, never CV text or evidence.
            await cache.set(key, 'persisted', ex=3600)
            return {'success': True, 'data': row[0], 'cached': True}
        try:
            cv = await run_in_threadpool(matcher.extract, raw, resume['mimeType'])
            if not cv or len(cv.strip()) < 20:
                raise ValueError('No readable CV text')
        except Exception:
            raise HTTPException(422, 'CV unreadable. Upload a text-based PDF or DOCX; scanned images require OCR.')
        result = await run_in_threadpool(matcher.analyze, cv, job)
        cv_vector, cv_meta = await run_in_threadpool(storage.encode, cv, 'query')
        jd = matcher.job_text(job)
        jd_vector, jd_meta = await run_in_threadpool(storage.encode, jd, 'passage')
        async with storage.pool.connection() as conn:
            version = await storage.save_embedding(conn, 'resume', resume['id'], owner, resume['contentHash'], cv_vector, cv_meta)
            await storage.save_embedding(conn, 'job', job['id'], None, hashlib.sha256(jd.encode()).hexdigest(), jd_vector, jd_meta)
            # Restore an identical hash invalidated by a metadata-only event.
            await conn.execute('UPDATE e5_embeddings SET invalidated_at=NULL WHERE model_version_id=%s AND ((entity_type=\'resume\' AND entity_id=%s AND content_hash=%s) OR (entity_type=\'job\' AND entity_id=%s AND content_hash=%s))',
                (version, resume['id'], resume['contentHash'], job['id'], hashlib.sha256(jd.encode()).hexdigest()))
            await conn.execute('INSERT INTO match_results(user_id,resume_id,job_id,model_version_id,input_hash,result) VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT(user_id,resume_id,job_id,model_version_id,input_hash) DO UPDATE SET result=excluded.result',
                (owner, resume['id'], job['id'], version, digest, json.dumps(result)))
        await cache.set(key, 'persisted', ex=3600)
        return {'success': True, 'data': result, 'cached': False}
    finally:
        MEMO.reset(token)
        slot.release()


@app.post('/api/matches/jobs/{job_id}/resumes/{resume_id}')
async def match(job_id: str, resume_id: str, authorization: str = Header(None)):
    user = await principal(authorization, 'jobseeker')
    job = await source_job(job_id, authorization)
    resume = await storage.service_get(f"{os.environ['RESUME_SERVICE_URL']}/api/resumes/internal/{valid_id(resume_id)}/content", internal=True)
    if resume['userId'] != user['id']:
        raise HTTPException(404, 'CV not found')
    return await compute(job, resume, user['id'], user['id'])


async def own_cv(resume_id, authorization):
    user = await principal(authorization, 'jobseeker')
    resume = await storage.service_get(f"{os.environ['RESUME_SERVICE_URL']}/api/resumes/internal/{valid_id(resume_id)}/content", internal=True)
    if resume['userId'] != user['id']:
        raise HTTPException(404, 'CV not found')
    return resume


@app.get('/api/matches/resumes/{resume_id}/text')
async def cv_text(resume_id: str, authorization: str = Header(None)):
    resume = await own_cv(resume_id, authorization)
    try:
        text = await run_in_threadpool(matcher.extract, base64.b64decode(resume['fileBase64'], validate=True), resume['mimeType'])
    except Exception:
        raise HTTPException(422, 'Unreadable CV. Use text-based PDF or DOCX.')
    return {'success': True, 'data': {'text': text, 'resumeId': resume_id}}


class CVRevision(BaseModel):
    text: str = Field(min_length=20, max_length=40000)


@app.post('/api/matches/resumes/{resume_id}/revision')
async def cv_revision(resume_id: str, payload: CVRevision, authorization: str = Header(None)):
    await own_cv(resume_id, authorization)
    document = Document()
    for line in payload.text.splitlines():
        document.add_paragraph(line)
    content = io.BytesIO()
    document.save(content)
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(f"{os.environ['RESUME_SERVICE_URL']}/api/resumes/upload",
            headers={'authorization': authorization}, files={'resume': ('cv-edited.docx', content.getvalue(),
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document')})
    if not response.is_success:
        raise HTTPException(503, 'Could not save CV revision')
    return response.json()


@app.post('/api/matches/jobs/{job_id}/ranking')
async def ranking(job_id: str, authorization: str = Header(None)):
    user = await principal(authorization, 'employer')
    job = await source_job(job_id, authorization)
    if job.get('employerId') != user['id']:
        raise HTTPException(404, 'Job not found')
    # Application service scopes the page to this owned job before pagination.
    applications = await storage.service_get(f"{os.environ['APPLICATION_SERVICE_URL']}/api/applications?jobId={job['id']}&limit=20", authorization)
    rows = []
    for application in applications['applications']:
        try:
            resume = await storage.service_get(f"{os.environ['APPLICATION_SERVICE_URL']}/api/applications/{application['id']}/matching-content", authorization)
            result = await compute(job, resume, application['userId'], user['id'])
            rows.append({'applicationId': application['id'], 'applicantName': application['applicantName'], **result})
        except HTTPException as exc:
            rows.append({'applicationId': application['id'], 'applicantName': application['applicantName'], 'error': exc.detail})
    rows.sort(key=lambda row: row.get('data', {}).get('overallScore', -1), reverse=True)
    return {'success': True, 'data': rows, 'limit': 20, 'totalApplications': applications.get('pagination', {}).get('totalApplications'),
            'warning': 'Decision support only. No automatic rejection. First 20 applications; narrow the job pool for larger demos.'}
