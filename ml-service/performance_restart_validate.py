import json
import subprocess
import time
from inference_performance_run import request, OUT

start=time.perf_counter()
subprocess.run(['docker','compose','-f','compose.research.yaml','-f','compose.performance.yaml','restart','matching'],check=True)
for _ in range(100):
    try:
        if request('/ready')[0]==200:break
    except OSError:pass
    time.sleep(.25)
ready=time.perf_counter()-start
token=request('/research/session/employer',method='POST')[1]['token']
request('/research/admin/cache/reset?disable_embeddings=true',token,'POST')
candidate=request('/research/session/candidate',method='POST')[1]['token']
status,data,ms,_=request('/research/matches/practical?cache=false',candidate)
profile=request('/research/performance/profile',token)[1]
expected=json.loads((OUT/'baseline-t2-predictions.json').read_text())['practical']
result={'restart_to_ready_seconds':ready,'first_inference_http_ms':ms,'status':status,
        'prediction_exact_equal':data.get('data')==expected,'runtime':profile['environment']}
(OUT/'COLD_START_AND_FIRST_INFERENCE.json').write_text(json.dumps(result,indent=2))
request('/research/admin/cache/reset',token,'POST')
print(json.dumps(result))
