import json
import subprocess
import time
from research_integration_validate import ROOT, OUT, request

start=time.monotonic()
subprocess.run(['docker','compose','-f','compose.research.yaml','restart','matching'],cwd=ROOT,check=True)
observed=[]
for _ in range(80):
    status,_=request('/ready');observed.append(status)
    if status==200:break
    time.sleep(.25)
result={'restart_to_gateway_ready_seconds':time.monotonic()-start,'readiness_statuses':observed,'ready':observed[-1]==200}
(OUT/'COLD_START.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result))
