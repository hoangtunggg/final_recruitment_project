"""Capture actual process/container resource scope without model initialization."""
import json
import subprocess
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'ml-service/artifacts-e5/inference-performance-v1'


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    cpu=subprocess.check_output(['lscpu'],text=True)
    inspect=json.loads(subprocess.check_output(['docker','inspect','jobportal-t0-research-matching-1'],text=True))[0]
    code="""import json,os,resource,importlib.metadata as m
from pathlib import Path
p=Path('/proc/1/status').read_text()
v={line.split(':')[0]:line.split(':')[1].strip() for line in p.splitlines() if line.startswith(('VmRSS:','VmHWM:','VmSwap:','Threads:'))}
print(json.dumps({'process_pid_1':v,'cpu_stat':Path('/sys/fs/cgroup/cpu.stat').read_text(),'cgroup_memory_peak_bytes':int(Path('/sys/fs/cgroup/memory.peak').read_text()),'cgroup_swap_peak_bytes':int(Path('/sys/fs/cgroup/memory.swap.peak').read_text()),'versions':{n:m.version(n) for n in ('torch','transformers','tokenizers','numpy')},'environment':{k:os.getenv(k) for k in ('E5_TORCH_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS','CVJD_MATCHING_ENABLED')}}))"""
    process=json.loads(subprocess.check_output(['docker','compose','-f','compose.research.yaml','exec','-T','matching','python','-c',code],cwd=ROOT,text=True))
    out={'host_lscpu':cpu,'container':{k:inspect['HostConfig'][k] for k in ('NanoCpus','Memory','MemorySwap')},**process}
    (OUT/'RESOURCE_ENVIRONMENT.json').write_text(json.dumps(out,indent=2));print(json.dumps(process))


if __name__=='__main__':main()
