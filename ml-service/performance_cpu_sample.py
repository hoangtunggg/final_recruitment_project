import json
import subprocess
import time
from pathlib import Path

def read():
    raw=subprocess.check_output(['docker','exec','jobportal-t0-research-matching-1','cat','/sys/fs/cgroup/cpu.stat'],text=True)
    return {k:int(v) for k,v in (line.split() for line in raw.splitlines())}

before=read();started=time.monotonic();time.sleep(10);after=read();elapsed=time.monotonic()-started
out={'sample_seconds':elapsed,'cpu_percent_one_core_units':(after['usage_usec']-before['usage_usec'])/1e6/elapsed*100,
     'throttled_seconds':(after['throttled_usec']-before['throttled_usec'])/1e6,'before':before,'after':after}
root=Path(__file__).resolve().parent/'artifacts-e5/inference-performance-v1'
(root/'OPTIMIZED_CPU_SAMPLE.json').write_text(json.dumps(out,indent=2));print(json.dumps(out))
