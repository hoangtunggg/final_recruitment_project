"""Reuse existing live suites while preserving all historical output manifests."""
import importlib
import json
import subprocess
import time
from pathlib import Path
import research_integration_validate as live

OUT=Path(__file__).resolve().parent/'artifacts-e5/inference-performance-v1/regression'
OUT.mkdir(parents=True,exist_ok=True)
live.OUT=OUT
live.main()
importlib.import_module('research_security_validate')
token=live.request('/research/session/candidate',method='POST')[1]['token']
try:
    subprocess.run(['docker','compose','-f','compose.research.yaml','stop','redis'],check=True)
    redis_down=live.request('/ready')[0]
finally:
    subprocess.run(['docker','compose','-f','compose.research.yaml','start','redis'],check=True)
for _ in range(30):
    if live.request('/ready')[0]==200:break
    time.sleep(.5)
recovered=live.request('/research/matches/practical?cache=false',token)[0]
(OUT/'OUTAGE_RESULTS.json').write_text(json.dumps({'redis_down_readiness':redis_down,'recovered_status':recovered,
    'postgres_outage':'SKIPPED: stopping tmpfs PostgreSQL would lose fixture DB; no-reset constraint preserved',
    'postgres_live_checks':True},indent=2))
