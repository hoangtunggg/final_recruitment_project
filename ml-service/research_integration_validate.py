"""Actual loopback gateway integration and separated HTTP cache benchmarks."""
import concurrent.futures
import hashlib
import json
import statistics
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'ml-service/artifacts-e5/final-research-integration-v1'
BASE='http://127.0.0.1:8011'


def request(path,token=None,method='GET'):
    req=urllib.request.Request(BASE+path,method=method,headers={'Authorization':'Bearer '+token} if token else {})
    try:
        with urllib.request.urlopen(req,timeout=30) as r:return r.status,json.loads(r.read())
    except urllib.error.HTTPError as e:
        body=e.read()
        try:payload=json.loads(body)
        except ValueError:payload={'detail':'Non-JSON gateway error'}
        return e.code,payload


def sql(query):
    return subprocess.check_output(['docker','compose','-f','compose.research.yaml','exec','-T','postgres','psql','-U','research','-d','research','-Atc',query],cwd=ROOT,text=True).strip()


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    tests=[]
    def check(name,condition):
        tests.append({'name':name,'pass':bool(condition)})
    for _ in range(40):
        ready=request('/ready')
        if ready[0]==200:break
        time.sleep(.5)
    check('gateway_postgres_vector_redis_model_readiness',ready[0]==200)
    tokens={a:request('/research/session/'+a,method='POST')[1]['token'] for a in ('candidate','other-candidate','employer','other-employer')}
    check('missing_auth_401',request('/research/matches/practical')[0]==401)
    check('invalid_token_401',request('/research/matches/practical','invalid')[0]==401)
    check('candidate_ownership_404',request('/research/matches/practical',tokens['other-candidate'])[0]==404)
    check('employer_cannot_use_candidate_route',request('/research/matches/practical',tokens['employer'])[0]==403)
    check('candidate_cannot_rank',request('/research/jobs/00000000-0000-4000-8000-000000000010/ranking',tokens['candidate'])[0]==403)
    check('employer_job_ownership_404',request('/research/jobs/00000000-0000-4000-8000-000000000010/ranking',tokens['other-employer'])[0]==404)
    check('unknown_cv_404',request('/research/matches/unknown',tokens['candidate'])[0]==404)
    request('/research/admin/cache/reset',tokens['employer'],'POST')
    before=time.monotonic();first=request('/research/matches/practical',tokens['candidate']);first_seconds=time.monotonic()-before
    check('candidate_uncached_200',first[0]==200 and not first[1].get('cached',True))
    repeat=request('/research/matches/practical',tokens['candidate'])
    check('candidate_redis_hit',repeat[0]==200 and repeat[1].get('cached') is True)
    check('cache_prediction_identity',first[1].get('data')==repeat[1].get('data'))
    result=first[1].get('data',{}).get('result',{})
    check('scorer_supported_explanations',all(k in result for k in ('required','preferred','experience','seniority','documentCoverage','constraintAnalysis')))
    check('no_automatic_rejection',first[1].get('data',{}).get('automaticRejection') is False)
    ranking=request('/research/jobs/00000000-0000-4000-8000-000000000010/ranking',tokens['employer'])
    values=ranking[1].get('candidates',[])
    scores=[v['data']['result']['overallScore'] for v in values]
    check('employer_three_candidates_sorted',ranking[0]==200 and len(values)==3 and scores==sorted(scores,reverse=True))
    practical=next((v for v in values if v['data']['fixtureId']=='practical'),{})
    check('cross_actor_cache_isolation',practical.get('cached') is False)
    check('ranking_preserves_candidate_prediction',practical.get('data',{}).get('result')==result)
    counts=sql("SELECT (SELECT count(*) FROM e5_embeddings),(SELECT count(*) FROM e5_embedding_parts),(SELECT count(*) FROM match_results), (SELECT min(vector_dims(embedding)) FROM e5_embeddings), (SELECT max(vector_dims(embedding)) FROM e5_embeddings)")
    check('live_pgvector_384_documents_parts',counts.split('|')[3:]==['384','384'] and int(counts.split('|')[1])>0)
    existing=counts
    request('/research/admin/cache/reset',tokens['employer'],'POST');request('/research/matches/practical',tokens['candidate'])
    check('idempotent_persistence',sql("SELECT (SELECT count(*) FROM e5_embeddings),(SELECT count(*) FROM e5_embedding_parts),(SELECT count(*) FROM match_results), (SELECT min(vector_dims(embedding)) FROM e5_embeddings), (SELECT max(vector_dims(embedding)) FROM e5_embeddings)")==existing)
    check('model_version_metadata',sql("SELECT bool_and(vector_dimensions=384 AND metadata ? 'calibration_sha256' AND metadata ? 'scoring_version') FROM model_versions")=='t')
    check('cosine_retrieval_self_distance',float(sql("SELECT embedding <=> embedding FROM e5_embeddings LIMIT 1"))<1e-5)
    event=request('/research/admin/invalidate/practical',tokens['employer'],'POST')[1]
    processed=False
    for _ in range(20):
        if sql("SELECT count(*) FROM processed_events WHERE event_id='"+event['eventId']+"'")=='1':processed=True;break
        time.sleep(.2)
    check('redis_event_processed',processed)
    check('event_invalidates_documents_and_parts',sql("SELECT (SELECT count(*) FROM e5_embeddings WHERE entity_id='00000000-0000-4000-8000-000000000020' AND invalidated_at IS NOT NULL)>0 AND (SELECT count(*) FROM e5_embedding_parts WHERE entity_id='00000000-0000-4000-8000-000000000020' AND invalidated_at IS NOT NULL)>0")=='t')
    performance=[]
    for mode in ('cached','uncached'):
        request('/research/admin/cache/reset?disable_embeddings='+('true' if mode=='uncached' else 'false'),tokens['employer'],'POST')
        if mode=='cached':request('/research/matches/practical',tokens['candidate'])
        for concurrency in (1,2,4,8):
            def invoke(_):
                start=time.monotonic();status,_=request('/research/matches/practical?cache='+('true' if mode=='cached' else 'false'),tokens['candidate'])
                return time.monotonic()-start,status
            start=time.monotonic()
            with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as ex: measured=list(ex.map(invoke,range(8)))
            elapsed=time.monotonic()-start;ok=sorted(t for t,s in measured if s==200)
            performance.append({'mode':mode,'concurrency':concurrency,'requests':8,'successes':len(ok),
                'status_counts':{str(s):sum(status==s for _,status in measured) for s in {s for _,s in measured}},
                'p50_ms':statistics.median(ok)*1000 if ok else None,
                'p95_ms':ok[-1]*1000 if ok else None,'p99_ms':ok[-1]*1000 if ok else None,
                'throughput_success_per_second':len(ok)/elapsed,'elapsed_seconds':elapsed,'small_sample':True})
    request('/research/admin/cache/reset',tokens['employer'],'POST')
    (OUT/'HTTP_INTEGRATION_RESULTS.json').write_text(json.dumps({'tests':tests,'all_pass':all(x['pass'] for x in tests),'first_uncached_http_seconds':first_seconds,'database_counts':counts,'ranking_scores':scores},indent=2))
    (OUT/'HTTP_BENCHMARKS.json').write_text(json.dumps(performance,indent=2))
    print(json.dumps({'pass':sum(t['pass'] for t in tests),'total':len(tests),'failures':[t['name'] for t in tests if not t['pass']],'performance':performance}))


if __name__=='__main__':main()
