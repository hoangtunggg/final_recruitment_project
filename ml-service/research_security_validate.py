import json
import subprocess
import urllib.error
import urllib.request
from research_integration_validate import request, OUT, ROOT

checks=[]
for kind in ('expired','wrong-scope'):
    code="import jwt,time; p={'id':'00000000-0000-4000-8000-000000000001','role':'jobseeker','scope':'"+('production' if kind=='wrong-scope' else 'fictional-research')+"','exp':time.time()+"+('-10' if kind=='expired' else '60')+"}; print(jwt.encode(p,'fictional-research-only-not-production-secret',algorithm='HS256'))"
    token=subprocess.check_output(['docker','compose','-f','compose.research.yaml','exec','-T','matching','python','-c',code],cwd=ROOT,text=True).strip()
    status,_=request('/research/matches/practical',token)
    checks.append({'name':kind,'status':status,'pass':status==(401 if kind=='expired' else 403)})
req=urllib.request.Request('http://127.0.0.1:8011/research/session/candidate',data=b'x'*20000,method='POST')
try:urllib.request.urlopen(req);status=200
except urllib.error.HTTPError as e:status=e.code
checks.append({'name':'gateway_body_limit','status':status,'pass':status==413})
check,_=request('/research/matches/practical',method='POST')
checks.append({'name':'arbitrary_cv_submission_not_supported','status':check,'pass':check==405})
logs=subprocess.check_output(['docker','compose','-f','compose.research.yaml','logs','--no-color','matching','gateway'],cwd=ROOT,text=True)
checks.append({'name':'no_raw_fixture_or_bearer_in_logs','pass':'Fictional profile.' not in logs and 'Bearer eyJ' not in logs})
(OUT/'SECURITY_RESULTS.json').write_text(json.dumps(checks,indent=2));print(json.dumps(checks))
