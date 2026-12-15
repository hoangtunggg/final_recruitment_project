"""CPU inference/resource measurement on synthetic fixtures only."""
import importlib.util
import json
import resource
import statistics
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

start=time.monotonic()
path=Path('/workspace/microservices/matching-service/research_demo.py')
spec=importlib.util.spec_from_file_location('research_demo',path)
demo=importlib.util.module_from_spec(spec); spec.loader.exec_module(demo)
cold=time.monotonic()-start
results=[]
for name in demo.FIXTURES:
    started=time.monotonic(); result=demo.match(name)
    results.append({'fixture':name,'seconds':time.monotonic()-started,'result':result})
performance=[]
for concurrency in (1,2,4,8):
    def invoke(_):
        began=time.monotonic()
        try: demo.match('practical'); status=200
        except Exception as exc: status=getattr(exc,'status_code',500)
        return time.monotonic()-began,status
    began=time.monotonic()
    with ThreadPoolExecutor(max_workers=concurrency) as executor: timings=list(executor.map(invoke,range(8)))
    elapsed=time.monotonic()-began
    ordered=sorted(t[0] for t in timings)
    performance.append({'concurrency':concurrency,'requests':8,'elapsed_seconds':elapsed,'throughput_requests_per_second':8/elapsed,
        'p50_seconds':statistics.median(ordered),'p95_seconds':ordered[-1],'p99_seconds':ordered[-1],
        'status_counts':{str(s):sum(t[1]==s for t in timings) for s in set(t[1] for t in timings)},
        'small_sample_percentiles':True})
out={'cold_import_and_model_load_seconds':cold,'fixtures':results,'warm_performance':performance,
     'peak_rss_kib':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
     'swaps':resource.getrusage(resource.RUSAGE_SELF).ru_nswap,'scope':'direct synthetic inference; not production HTTP latency'}
Path('/output/inference-performance.json').write_text(json.dumps(out,indent=2))
print(json.dumps({k:v for k,v in out.items() if k!='fixtures'}))
