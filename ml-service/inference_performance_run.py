"""Repeated gateway benchmarks on three existing fictional fixtures only."""
import argparse
import concurrent.futures
import json
import math
import statistics
import time
import urllib.error
import urllib.request
from pathlib import Path

OUT=Path(__file__).resolve().parent/'artifacts-e5/inference-performance-v1'
BASE='http://127.0.0.1:8011'


def request(path,token=None,method='GET'):
    req=urllib.request.Request(BASE+path,method=method,headers={'authorization':'Bearer '+token} if token else {})
    started=time.perf_counter()
    try:
        with urllib.request.urlopen(req,timeout=30) as r:return r.status,json.loads(r.read()),(time.perf_counter()-started)*1000,r.headers.get('Server-Timing','')
    except urllib.error.HTTPError as e:
        try:data=json.loads(e.read())
        except ValueError:data={}
        return e.code,data,(time.perf_counter()-started)*1000,''


def quantile(values,q):
    return sorted(values)[max(0,math.ceil(len(values)*q)-1)] if values else None


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--mode',choices=('baseline','reuse'),default='baseline');parser.add_argument('--threads',type=int,default=2)
    parser.add_argument('--count',type=int,default=100);parser.add_argument('--profile-only',action='store_true')
    parser.add_argument('--label');parser.add_argument('--only',choices=('uncached','cached','employer_ranking','embedding_available'));args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    for _ in range(80):
        if request('/ready')[0]==200:break
        time.sleep(.25)
    candidate=request('/research/session/candidate',method='POST')[1]['token']
    employer=request('/research/session/employer',method='POST')[1]['token']
    assert request(f'/research/performance/config?mode={args.mode}&threads={args.threads}',employer,'POST')[0]==200
    reset=lambda disable:request('/research/admin/cache/reset?disable_embeddings='+str(disable).lower(),employer,'POST')
    reset(True)
    parity={};fixtures=('practical','learning','contradiction')
    for f in fixtures:
        status,data,ms,_=request('/research/matches/'+f+'?cache=false',candidate)
        assert status==200,(status,data)
        parity[f]=data['data']
    profile=request('/research/performance/profile',employer)[1]
    label=args.label or f'{args.mode}-t{args.threads}'
    (OUT/f'{label}-initial-profile.json').write_text(json.dumps(profile,indent=2))
    (OUT/f'{label}-predictions.json').write_text(json.dumps(parity,indent=2))
    forward=[r['forward_calls'] for r in profile['requests'][-3:]]
    timings={k:statistics.mean(r['timings_ms'].get(k,0) for r in profile['requests'][-3:]) for k in {k for r in profile['requests'][-3:] for k in r['timings_ms']}}
    (OUT/f'{label}-profiling-summary.json').write_text(json.dumps({'forward_calls':forward,'mean_phase_ms':timings,'environment':profile['environment']},indent=2))
    if args.profile_only:
        print(json.dumps({'label':label,'forward_calls':forward,'mean_phase_ms':timings}));return
    results=[]
    configurations=[('cached',1),('embedding_available',1),*[('uncached',c) for c in (1,2,4,8)],('employer_ranking',1)]
    if args.only:configurations=[c for c in configurations if c[0]==args.only]
    for kind,concurrency in configurations:
        reset(kind=='uncached')
        if kind=='employer_ranking':
            path='/research/jobs/00000000-0000-4000-8000-000000000010/ranking?cache=false';token=employer
        else:path='/research/matches/practical?cache='+('true' if kind=='cached' else 'false');token=candidate
        # Three warm-up requests per configuration, never included in percentiles.
        for _ in range(3):request(path,token)
        def invoke(_):
            return request(path,token)
        started=time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as executor:
            measured=list(executor.map(invoke,range(args.count)))
        elapsed=time.perf_counter()-started
        times=[r[2] for r in measured if r[0]==200]
        queues=[];applications=[]
        for _,_,_,header in measured:
            fields=dict((part.split(';')[0],float(part.split('=')[1])) for part in header.split(',') if ';dur=' in part)
            if 'queue_wait' in fields:queues.append(fields['queue_wait'])
            if 'application' in fields:applications.append(fields['application'])
        results.append({'configuration':label,'workload':kind,'concurrency':concurrency,'requests':args.count,'warmups':3,
            'successes':len(times),'statuses':{str(s):sum(r[0]==s for r in measured) for s in {r[0] for r in measured}},
            'p50_ms':quantile(times,.5),'p95_ms':quantile(times,.95),'p99_ms':quantile(times,.99),
            'success_per_second':len(times)/elapsed,'queue_p95_ms':quantile(queues,.95),'application_p95_ms':quantile(applications,.95),
            'result_cache_hits':sum(r[1].get('cached') is True for r in measured),'elapsed_seconds':elapsed})
        (OUT/f'{label}-http.json').write_text(json.dumps(results,indent=2))
        print(json.dumps(results[-1]),flush=True)
    reset(False)
    profile=request('/research/performance/profile',employer)[1]
    (OUT/f'{label}-profile.json').write_text(json.dumps(profile,indent=2))


if __name__=='__main__':main()
