"""Bounded dependency outage checks on the disposable fictional stack."""
import json
import subprocess
import time
from research_integration_validate import request, OUT, ROOT, sql


def compose(*args):
    subprocess.run(['docker','compose','-f','compose.research.yaml',*args],cwd=ROOT,check=True,stdout=subprocess.DEVNULL)


def main():
    token=request('/research/session/candidate',method='POST')[1]['token']
    results=[]
    for service in ('redis','postgres'):
        try:
            compose('stop',service)
            results.append({'service':service,'readiness_status':request('/ready')[0],
                'uncached_match_status':request('/research/matches/practical?cache=false',token)[0]})
        finally:
            compose('start',service)
        for _ in range(50):
            if request('/ready')[0]==200:break
            time.sleep(.5)
    # Recovered inference also restores valid vectors after an event invalidated them.
    status,_=request('/research/matches/practical?cache=false',token)
    results.append({'recovered_status':status,'restored_document_and_part_vectors':sql("SELECT (SELECT count(*) FROM e5_embeddings WHERE entity_id='00000000-0000-4000-8000-000000000020' AND invalidated_at IS NULL)>0 AND (SELECT count(*) FROM e5_embedding_parts WHERE entity_id='00000000-0000-4000-8000-000000000020' AND invalidated_at IS NULL)>0")=='t'})
    (OUT/'OUTAGE_RESULTS.json').write_text(json.dumps(results,indent=2))
    print(json.dumps(results))


if __name__=='__main__':main()
