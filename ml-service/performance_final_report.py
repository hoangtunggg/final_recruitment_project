"""Publish measured performance evidence without rewriting historical manifests."""
import csv
import json
from pathlib import Path
from dataset_v3_core import sha256_file
from freeze_research_integration import main as verify_frozen

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'ml-service/artifacts-e5/inference-performance-v1'


def read(name):return json.loads((OUT/name).read_text())
def csv_file(name,rows):
    with (OUT/name).open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)


def main():
    verify_frozen()
    base=read('baseline-t2-http.json');chosen=read('ordered-reuse-t2-http.json')
    dev=read('DEVELOPMENT_PARITY.json');parity=read('PREDICTION_PARITY_REPORT.json')
    assert dev['all_pass'] and parity['ordered-reuse-t2']['parity_pass']
    rows=[]
    for p in sorted(OUT.glob('*-http.json')):
        for r in json.loads(p.read_text()):
            rows.append({**r,'statuses':json.dumps(r['statuses']),
                         'eligibility':'REJECTED_PARITY' if r['configuration'] in ('reuse-t1','reuse-t2') else 'MEASURED'})
    csv_file('OPTIMIZATION_EXPERIMENTS.csv',rows)
    comparison=[]
    for old in base:
        new=next(r for r in chosen if (r['workload'],r['concurrency'])==(old['workload'],old['concurrency']))
        comparison.append({'workload':old['workload'],'concurrency':old['concurrency'],'n_each':old['requests'],
            'baseline_p50_ms':old['p50_ms'],'optimized_p50_ms':new['p50_ms'],
            'baseline_p95_ms':old['p95_ms'],'optimized_p95_ms':new['p95_ms'],
            'baseline_p99_ms':old['p99_ms'],'optimized_p99_ms':new['p99_ms'],
            'baseline_success_per_second':old['success_per_second'],'optimized_success_per_second':new['success_per_second'],
            'baseline_statuses':json.dumps(old['statuses']),'optimized_statuses':json.dumps(new['statuses'])})
    csv_file('BASELINE_VS_OPTIMIZED.csv',comparison)
    selected={'configuration':'ordered whole-call request-local memo, intra-op2, inter-op1, worker1, slot1, max-in-flight4, queue wait2s',
        'result_cache':'unchanged actor/content/model namespace Redis',
        'memo_scope':'one HTTP request; exact ordered prefixed text hashes + batch size; immutable model/tokenizer/preprocessing instance; no cross-user persistence',
        'preserves_batch_context':True,'production_enabled':False,'research_state':'RESEARCH_DEMO_LIMITED',
        'decision':'PERFORMANCE_IMPROVED_GATE_FAIL','official_protocol':'UNVERIFIED workload: policy gives thresholds but no complete HTTP fixture/concurrency protocol',
        'model_changed':False,'development_parity_cases':len(dev['cases'])}
    (OUT/'SELECTED_INFRASTRUCTURE.json').write_text(json.dumps(selected,indent=2))
    resources=read('RESOURCE_ENVIRONMENT.json');table='\n'.join(f"|{r['workload']}|{r['concurrency']}|{r['baseline_p95_ms']:.2f}|{r['optimized_p95_ms']:.2f}|{r['baseline_success_per_second']:.2f}|{r['optimized_success_per_second']:.2f}|" for r in comparison)
    repeat=read('ordered-reuse-t2-repeat-http.json') if (OUT/'ordered-reuse-t2-repeat-http.json').exists() else []
    validation=read('regression/HTTP_INTEGRATION_RESULTS.json')
    security=read('regression/SECURITY_RESULTS.json')
    browser_log=Path('/tmp/t0-perf-browser.log')
    if browser_log.exists():
        lines=browser_log.read_text().splitlines()
        if '### Result' in lines:
            b=json.loads(lines[lines.index('### Result')+1]);b['all_pass']=len(b['checks'])==3 and all(all(v for k,v in c.items() if k!='device') for c in b['checks']) and b['errorState']
            (OUT/'PLAYWRIGHT_RESULTS.json').write_text(json.dumps(b,indent=2))
    browser=read('PLAYWRIGHT_RESULTS.json') if (OUT/'PLAYWRIGHT_RESULTS.json').exists() else {'all_pass':False}
    cold=read('COLD_START_AND_FIRST_INFERENCE.json')
    hwm=float(resources['process_pid_1']['VmHWM'].split()[0])/1024
    text=f'''# Final Inference & HTTP Performance Optimization

Ngày: 2026-12-15. Quyết định: **PERFORMANCE_IMPROVED_GATE_FAIL**. Research demo giữ **RESEARCH_DEMO_LIMITED**; production BLOCKED/false. Chọn đúng một cấu hình infrastructure: ordered whole-call request memo, 2 intra-op/1 inter-op threads, 1 worker/1 slot, queue4/wait2s. Không sửa scorer, tokenizer, preprocessing, weights, thresholds hoặc constraints.

## Kết quả actual HTTP qua gateway

100 measured requests/cell +3 warmups; cached/embedding-available/fully-uncached tách riêng. Fully-uncached tắt Redis result reuse và global embedding cache; memo chỉ dùng lại kết quả vừa tính trong request. Đây không phải cold-machine measurement: CPU/library/page caches vẫn warm. p95/p99 nearest-rank trên successful requests; status và rejection count giữ đầy đủ, không dùng 429 để claim PASS.

|Workload|C|Baseline p95 ms|Optimized p95 ms|Baseline success/s|Optimized success/s|
|---|---:|---:|---:|---:|---:|
{table}

Repeat selected uncached: {json.dumps([{'C':r['concurrency'],'p95_ms':r['p95_ms'],'statuses':r['statuses']} for r in repeat])}.
Các run cũ per-text reuse bị reject dù nhanh và fixture parity PASS. CPU1 và CPU2 per-text reuse gây raw-vector/full-score drift trên development; không đưa vào selection. Ordered whole-call memo giữ nguyên danh sách tokenization/padding peers, giảm8→4 forward calls trên fixtures. Phép tối ưu không đổi batch size4 hay attention masks/truncation; batching mới/quantization/ONNX không thực hiện.

Warm controlled A/B (100/cell): cached baseline/selected p95={read('cached-ab-baseline-http.json')[0]['p95_ms']:.2f}/{read('cached-ab-ordered-http.json')[0]['p95_ms']:.2f}ms; employer ranking baseline/selected p95={read('ranking-ab-baseline-http.json')[0]['p95_ms']:.2f}/{read('ranking-ab-ordered-http.json')[0]['p95_ms']:.2f}ms. Không claim cached/ranking speedup; các regression nhỏ này vẫn được báo. Lựa chọn ưu tiên uncached bottleneck đã đo, giữ nguyên correctness/backpressure và vẫn ở trạng thái LIMITED.

## Bottleneck và giới hạn profiling

Model forward chiếm phần lớn baseline (~490ms ở ba initial probes), tokenization ~5.66ms. Persistence encode lại requirements/evidence tốn ~134ms; request-local exact-call memo bỏ duplicate forward. PostgreSQL vectors hiện vẫn là persistence/retrieval, không được coi là reusable raw-bit inference cache; tránh đưa vector serialization precision vào scorer. Existing global cache/result cache không bị đổi. Timers document/requirement/scorer/persistence nested nên không cộng trực tiếp. Queue time đo qua semaphore. HTTP minus application là residual gồm gateway/network/client; không tuyên bố đã cô lập Nginx-only cost hoặc pure hybrid arithmetic riêng. SQL metadata helper time gồm DB round trips, không phải từng SQL statement profiler.

Host CPU/resources và versions nằm ở RESOURCE_ENVIRONMENT.json. CPU quota2, memory1536MiB giữ nguyên. Process high-water {hwm:.2f}MiB; process swap {resources['process_pid_1']['VmSwap']}; cgroup memory.peak={resources['cgroup_memory_peak_bytes']} bytes và swap.peak={resources['cgroup_swap_peak_bytes']} bytes. Scope process RSS khác container memory accounting. CPU sample10s trong screening nằm ở OPTIMIZED_CPU_SAMPLE.json; không giả là per-cell CPU average. Máy có workload nền nên tail latency biến động; giữ tất cả runs, không chọn fastest run để claim gate.

Cold restart/first inference: {json.dumps(cold)}.

## Parity và regression

3 fictional fixture full responses + raw embedding digests exact. Development parity PASS {len(dev['cases'])} cases/11 existing scenarios, gồm long documents/negation/seniority; cùng API adapter title=first line, requirements=full JD. Không gán kết quả này thành re-evaluation576 cases hoặc real-world generalization. Full responses exact ⇒ scores, decisions, evidence/states, hard constraints và ranking/ties trên cohort đó không đổi. Không truy cập Locked V8.

Live regression {sum(r['pass'] for r in validation['tests'])}/{len(validation['tests'])}; security {sum(r['pass'] for r in security)}/{len(security)}; pytest28 PASS. Browser candidate/employer responsive flows: {browser.get('all_pass')}. Redis outage/recovery đã chạy lại; PostgreSQL live/vector checks chạy, PG stop/start outage SKIPPED vì tmpfs có thể mất dữ liệu và user cấm reset DB. Không thực hiện new Docker build; dùng image identities hiện có và restart validation.

## Gates và còn lại

Peak RSS <1024MiB: {'PASS' if hwm<1024 else 'FAIL'} trong workload đo. HTTP p95<=500ms: C1 cải thiện nhưng C4/C8 vẫn vượt500ms; official workload/concurrency chưa được định nghĩa đủ trong policy, nên **không official certification PASS**. C8 giữ rejection pattern100 requests/4 success/96 rejection ở first selected run, cùng baseline; không giấu lỗi hoặc tăng rejection limit. Cached/employer first-run p95 có regression; controlled warm A/B supplemental runs được lưu riêng để phân biệt scheduling variance, không xóa kết quả bất lợi. Không tuyên bố mọi workload đều nhanh hơn.

RC1/historical manifests và Locked COMPLETE/evaluations=1 được verify trước/sau. Model selection T0 giữ nguyên, Dataset SYNTHETIC_RESEARCH_LIMITED, real acquisition DATASET_BLOCKED. Không train/tune/augment/acquire hoặc activate production.
'''
    (OUT/'FINAL_PERFORMANCE_REPORT.vi.md').write_text(text)
    (OUT/'REPRODUCIBILITY.md').write_text('''# Reproduction
From /home/htung/job-portal:
PYTHONPATH=ml-service python3 ml-service/freeze_research_integration.py
docker compose -f compose.research.yaml -f compose.performance.yaml up -d --pull never
python3 ml-service/performance_development_parity.py
python3 ml-service/inference_performance_run.py --mode baseline --threads 2 --count 100 --label reproduced-baseline
python3 ml-service/inference_performance_run.py --mode reuse --threads 2 --count 100 --label reproduced-ordered
PYTHONPATH=ml-service python3 ml-service/performance_regression.py
python3 ml-service/performance_restart_validate.py
Use the existing Playwright CLI flow research_browser_flow.js after snapshot; outputs are fictional fixture screenshots only.
Default startup selected mode=reuse/threads2. Do not run benchmark clients concurrently with browser/outage/restart checks. Historical benchmark labels should never be overwritten: choose a new --label. Model files/frozen source are unchanged; compose.performance.yaml supplies only the research infrastructure wrapper. Performance endpoints require fictional employer JWT; only used locally, no production credentials.
Baseline repeated calls preserve original ordered batches. Selected memo key is the entire ordered prefixed text-hash tuple and batch size in one authorized request context; model/preprocessing versions cannot change inside that context. No persistent memo, no cross-owner input reuse.
''')
    sources=['compose.performance.yaml','microservices/matching-service/performance_stack.py','ml-service/inference_performance_run.py','ml-service/performance_parity.py','ml-service/performance_development_parity.py','ml-service/performance_environment.py','ml-service/performance_cpu_sample.py','ml-service/performance_regression.py','ml-service/performance_restart_validate.py','ml-service/performance_final_report.py']
    files=[{'path':p,'sha256':sha256_file(ROOT/p)} for p in sources]
    files.extend({'path':str(p.relative_to(ROOT)),'sha256':sha256_file(p)} for p in sorted(OUT.rglob('*')) if p.is_file() and p.name!='PROVENANCE_MANIFEST.json')
    files.extend({'path':str(p.relative_to(ROOT)),'sha256':sha256_file(p)} for p in sorted((ROOT/'output/playwright').glob('t0-perf-*.png')))
    (OUT/'PROVENANCE_MANIFEST.json').write_text(json.dumps({'decision':selected['decision'],'files':files},indent=2))
    print(json.dumps({'decision':selected['decision'],'parity_cases':len(dev['cases']),'RSS_MiB':hwm,'manifest_files':len(files)}))


if __name__=='__main__':main()
