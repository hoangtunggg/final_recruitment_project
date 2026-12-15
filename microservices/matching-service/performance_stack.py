"""Request-local embedding reuse and profiling around the unchanged research scorer."""
import contextvars
import hashlib
import json
import os
import resource
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch
from fastapi import Header, HTTPException
import research_stack as baseline

app=baseline.app
CTX=contextvars.ContextVar('performance_request',default=None)
MODE=os.getenv('T0_PERFORMANCE_MODE','baseline')
profiles=[]
original_encode=baseline.matcher.MODEL.encode_texts


def add(name,seconds):
    ctx=CTX.get()
    if ctx is not None:ctx['timings_ms'][name]+=seconds*1000


class TokenizerProxy:
    def __init__(self,original):self.original=original
    def __getattr__(self,name):return getattr(self.original,name)
    def __call__(self,*args,**kwargs):
        started=time.perf_counter()
        try:return self.original(*args,**kwargs)
        finally:add('tokenization',time.perf_counter()-started)


baseline.matcher.MODEL.tokenizer=TokenizerProxy(baseline.matcher.MODEL.tokenizer)
original_forward=baseline.matcher.MODEL.model.forward
def forward(*args,**kwargs):
    started=time.perf_counter();ctx=CTX.get()
    if ctx is not None:
        ctx['forward_calls']+=1
        ctx['inference_mode']=torch.is_inference_mode_enabled()
    try:return original_forward(*args,**kwargs)
    finally:add('model_forward',time.perf_counter()-started)
baseline.matcher.MODEL.model.forward=forward


def encode(texts,batch_size=4):
    values=list(texts);ctx=CTX.get();started=time.perf_counter()
    if ctx is None:return original_encode(values,batch_size)
    ctx['encode_calls']+=1
    keys=[hashlib.sha256(t.encode()).hexdigest() for t in values]
    if MODE=='reuse' and values:
        # Preserve complete ordered call/batch context, including padding peers.
        # Reusing individual texts across different batches can change float rounding.
        memo=ctx['memo'];key=(batch_size,tuple(keys))
        if key in memo:
            out=memo[key];ctx['request_reused_vectors']+=len(values)
        else:
            out=original_encode(values,batch_size);memo[key]=out
    else:out=original_encode(values,batch_size)
    for key,vec in zip(keys,out):ctx['embedding_digests'][key]=hashlib.sha256(vec.tobytes()).hexdigest()
    add('encode_texts_total',time.perf_counter()-started)
    return out
baseline.matcher.MODEL.encode_texts=encode


def wrap_sync(obj,name,label):
    original=getattr(obj,name)
    def wrapped(*a,**kw):
        started=time.perf_counter()
        try:return original(*a,**kw)
        finally:add(label,time.perf_counter()-started)
    setattr(obj,name,wrapped)


wrap_sync(baseline.matcher.MODEL,'chunks','preprocessing_and_chunking')
wrap_sync(baseline.matcher.MODEL,'similarity','document_similarity_total')
wrap_sync(baseline.matcher,'requirement_match','requirement_scoring_total')
wrap_sync(baseline.matcher,'constraint_evidence','constraint_extraction')
wrap_sync(baseline.matcher,'analyze','scorer_total')
wrap_sync(baseline.matcher.rules,'classify_skills','skill_classification')
wrap_sync(baseline.matcher.rules,'skill_evidence','skill_evidence')
wrap_sync(baseline,'user','authentication_validation')


def wrap_async(obj,name,label):
    original=getattr(obj,name)
    async def wrapped(*a,**kw):
        started=time.perf_counter()
        try:return await original(*a,**kw)
        finally:add(label,time.perf_counter()-started)
    setattr(obj,name,wrapped)


for name in ('get','set'):wrap_async(baseline.client,name,'redis_'+name)
for name in ('model_version','save_embedding','save_embedding_parts'):
    wrap_async(baseline.storage,name,'persistence_'+name)
wrap_async(baseline.HTTP_SLOT,'acquire','queue_wait')
original_analyze=baseline.analyze
async def analyze(fixture_id,principal,use_cache=True):
    ctx=CTX.get()
    return await original_analyze(fixture_id,principal,False if ctx and ctx.get('force_uncached') else use_cache)
baseline.analyze=analyze


@app.middleware('http')
async def profile(request,call_next):
    ctx={'timings_ms':defaultdict(float),'memo':{},'embedding_digests':{},'forward_calls':0,'encode_calls':0,'request_reused_vectors':0,
         'force_uncached':request.query_params.get('cache')=='false'}
    token=CTX.set(ctx);started=time.perf_counter()
    try:
        response=await call_next(request)
        total=(time.perf_counter()-started)*1000
        if request.url.path.startswith('/research/matches/') or request.url.path.endswith('/ranking'):
            ctx.pop('memo');ctx['timings_ms']=dict(ctx['timings_ms'])
            ctx.update(mode=MODE,threads=torch.get_num_threads(),path=request.url.path,status=response.status_code,application_ms=total)
            profiles.append(ctx)
            if len(profiles)>2000:del profiles[:1000]
            response.headers['Server-Timing']=','.join(f'{k};dur={v:.3f}' for k,v in ctx['timings_ms'].items())+f',application;dur={total:.3f}'
        return response
    finally:CTX.reset(token)


@app.post('/research/performance/config')
async def config(mode:str='baseline',threads:int=2,authorization:str=Header(None)):
    global MODE
    principal=baseline.user(authorization)
    if principal['id']!=baseline.EMP1:raise HTTPException(403,'Research administrator required')
    if mode not in ('baseline','reuse') or threads not in (1,2):raise HTTPException(400,'Unsupported bounded configuration')
    if baseline.IN_FLIGHT:raise HTTPException(409,'Requests still running')
    MODE=mode;torch.set_num_threads(threads)
    return {'mode':MODE,'threads':threads}


@app.get('/research/performance/profile')
async def profile_data(authorization:str=Header(None)):
    principal=baseline.user(authorization)
    if principal['id']!=baseline.EMP1:raise HTTPException(403,'Research administrator required')
    return {'requests':profiles,'environment':{'torch':torch.__version__,'tokenizer':type(baseline.matcher.MODEL.tokenizer.original).__name__,
        'intra_op':torch.get_num_threads(),'inter_op':torch.get_num_interop_threads(),
        'omp':os.getenv('OMP_NUM_THREADS'),'mkl':os.getenv('MKL_NUM_THREADS'),'eval':not baseline.matcher.MODEL.model.training,
        'max_rss_kib':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}}


@app.post('/research/performance/development-parity')
async def development_parity(authorization:str=Header(None)):
    principal=baseline.user(authorization)
    if principal['id']!=baseline.EMP1:raise HTTPException(403,'Research administrator required')
    if baseline.IN_FLIGHT:raise HTTPException(409,'Requests still running')
    from starlette.concurrency import run_in_threadpool
    async with baseline.HTTP_SLOT:
        return await run_in_threadpool(development_parity_sync)


def development_parity_sync():
    global MODE
    previous=MODE;cache_size=baseline.matcher.MODEL.cache_size;chosen_threads=torch.get_num_threads()
    selected=[];seen=defaultdict(int)
    source=Path('/workspace/ml-service/artifacts-e5/data/dev.jsonl')
    for line in source.read_text().splitlines():
        row=json.loads(line);scenario=row['label_kind']
        if seen[scenario]<2:selected.append(row);seen[scenario]+=1
    cases=[]
    try:
        baseline.matcher.MODEL.cache_size=0
        for row in selected:
            outputs=[];digests=[]
            # Shared documented API adapter, identical across the two implementations.
            jd={'title':row['jd'].splitlines()[0],'requirements':row['jd']}
            for mode in ('baseline','reuse'):
                MODE=mode
                torch.set_num_threads(2 if mode=='baseline' else chosen_threads)
                ctx={'timings_ms':defaultdict(float),'memo':{},'embedding_digests':{},'forward_calls':0,'encode_calls':0,'request_reused_vectors':0}
                token=CTX.set(ctx)
                try:outputs.append(baseline.matcher.analyze(row['cv'],jd));digests.append(ctx['embedding_digests'])
                finally:CTX.reset(token)
            cases.append({'id':row['source_id'],'scenario':row['label_kind'],
                          'full_result_exact_equal':outputs[0]==outputs[1],'raw_vectors_exact_equal':digests[0]==digests[1]})
    finally:
        MODE=previous;baseline.matcher.MODEL.cache_size=cache_size;torch.set_num_threads(chosen_threads)
    return {'cases':cases,'all_pass':all(r['full_result_exact_equal'] and r['raw_vectors_exact_equal'] for r in cases),
            'adapter':'jd title=first line, requirements=full authorized development JD; no labels modified or metrics tuned'}
