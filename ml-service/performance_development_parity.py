import json
import urllib.request
import time
from inference_performance_run import request, OUT

for _ in range(100):
    try:
        if request('/ready')[0]==200:break
    except OSError:pass
    time.sleep(.25)
token=request('/research/session/employer',method='POST')[1]['token']
req=urllib.request.Request('http://127.0.0.1:8011/research/performance/development-parity',method='POST',headers={'authorization':'Bearer '+token})
with urllib.request.urlopen(req,timeout=180) as response:result=json.loads(response.read())
(OUT/'DEVELOPMENT_PARITY.json').write_text(json.dumps(result,indent=2))
print(json.dumps({'cases':len(result['cases']),'all_pass':result['all_pass'],'failures':[r for r in result['cases'] if not r['full_result_exact_equal'] or not r['raw_vectors_exact_equal']]}))
