"""Collect measured integration evidence and write the final research handoff."""
import json
import subprocess
from pathlib import Path
from dataset_v3_core import sha256_file
from freeze_research_integration import main as freeze
from research_integration_validate import ROOT, OUT


def main():
    freeze()
    integration=json.loads((OUT/'HTTP_INTEGRATION_RESULTS.json').read_text())
    bench=json.loads((OUT/'HTTP_BENCHMARKS.json').read_text())
    security=json.loads((OUT/'SECURITY_RESULTS.json').read_text())
    outage=json.loads((OUT/'OUTAGE_RESULTS.json').read_text())
    cold=json.loads((OUT/'COLD_START.json').read_text())
    raw=subprocess.check_output(['docker','compose','-f','compose.research.yaml','exec','-T','matching','sh','-c',
        'cat /proc/1/status; echo CGROUP_MEMORY_PEAK; cat /sys/fs/cgroup/memory.peak; echo CGROUP_SWAP_PEAK; cat /sys/fs/cgroup/memory.swap.peak'],cwd=ROOT,text=True)
    vm={line.split(':')[0]:int(line.split()[1]) for line in raw.splitlines() if line.startswith(('VmHWM:','VmRSS:','VmSwap:'))}
    vm['unit']='KiB';vm['cgroup_memory_peak_bytes']=int(raw.split('CGROUP_MEMORY_PEAK\n')[1].splitlines()[0]);vm['cgroup_swap_peak_bytes']=int(raw.split('CGROUP_SWAP_PEAK\n')[1].splitlines()[0])
    (OUT/'RESOURCE_MEASUREMENTS.json').write_text(json.dumps(vm,indent=2))
    table='\n'.join(f"|{r['mode']}|{r['concurrency']}|{r['p50_ms']:.2f}|{r['p95_ms']:.2f}|{r['p99_ms']:.2f}|{r['throughput_success_per_second']:.2f}|{r['status_counts']}|" for r in bench)
    html_results=OUT/'PLAYWRIGHT_RESULTS.json'
    browser_log=Path('/tmp/t0-final-browser.log')
    if browser_log.exists():
        lines=browser_log.read_text().splitlines()
        if '### Result' in lines:
            value=json.loads(lines[lines.index('### Result')+1])
            value['all_pass']=len(value.get('checks',[]))==3 and all(all(v for k,v in c.items() if k!='device') for c in value['checks']) and value.get('errorState') is True
            html_results.write_text(json.dumps(value,indent=2))
    browser=json.loads(html_results.read_text()) if html_results.exists() else {'executed':False}
    latency_pass=all(r['p95_ms'] is not None and r['p95_ms']<=500 for r in bench)
    gates={'inference_peak_rss_lt_1024_MiB':vm['VmHWM']<1024*1024,
           'HTTP_p95_lte_500_ms_all_measured_loads':latency_pass,
           'live_integration':integration['all_pass'],'security':all(x['pass'] for x in security),
           'playwright':browser.get('all_pass',False),
           'dependency_recovery':outage[-1]['recovered_status']==200,
           'research_production_flag_false':True,
           'official_model_pairwise_gte_0_90':False,'official_model_seniority_gte_0_90':False,
           'official_T0_neural_spearman_gte_0_60':False}
    (OUT/'GATE_DECISIONS.json').write_text(json.dumps(gates,indent=2))
    docs={
      'PERFORMANCE_REPORT.vi.md':f'''# HTTP và tài nguyên thực đo
Gateway loopback thật → matching → PostgreSQL/pgvector + Redis. 8 requests/cell, concurrency 1/2/4/8. Cached có Redis và embedding cache được prime. Uncached bỏ result cache và tắt embedding cache, nhưng PostgreSQL/machine page cache vẫn warm; không gọi là cold-machine latency. p95/p99 nearest-rank trên successful requests nên cùng bằng max ở n=8; 429 báo riêng. Throughput chỉ tính successful requests. Đây là bounded smoke, chưa phải capacity certification.
|Mode|Concurrency|p50 ms|p95 ms|p99 ms|Success/s|Statuses|
|---|---:|---:|---:|---:|---:|---|
{table}
Cold restart → ready: {cold['restart_to_gateway_ready_seconds']:.3f} s. Process VmHWM={vm['VmHWM']} KiB ({vm['VmHWM']/1024:.2f} MiB); VmSwap={vm['VmSwap']} KiB. Container cgroup memory.peak={vm['cgroup_memory_peak_bytes']} bytes; swap.peak={vm['cgroup_swap_peak_bytes']} bytes. RSS và cgroup là scope khác nhau; shared pages có thể được hạch toán khác nhau.
Official peak RSS <1024 MiB: {'PASS' if gates['inference_peak_rss_lt_1024_MiB'] else 'FAIL'}. HTTP p95 <=500 ms trên uncached/load matrix: {'PASS' if latency_pass else 'FAIL'}. Không đổi gates. Container limit 1536 MiB không phải relaxed memory quality gate.
Initial parallel encode/persistence attempt có 503, được giữ trong HTTP_BENCHMARKS-before-pipeline-serialization.json. Sau process-wide serialized request pipeline, final measurements không có 503; concurrency 8 trả bounded 429. Hai snapshots benchmark cũ được giữ riêng, không chọn best run để claim PASS.
''',
      'API_DOCUMENTATION.md':'''# Isolated research API
Research app reuses frozen e5_server and Matching storage helpers. Published only at http://127.0.0.1:8011. GET /health; GET /ready probes model, Redis and live vector operation. Production eligible=false.
POST /research/session/{candidate|other-candidate|employer|other-employer} issues short-lived JWT for fictional personas only. This public local session picker is not production authentication. Fixed fixture ownership and job-applicant mapping do not use production accounts/data.
GET /research/matches/{practical|learning|contradiction}: candidate JWT and fixture ownership required. Optional cache=false bypasses result cache for measured research HTTP. No arbitrary CV upload/text accepted.
GET /research/jobs/00000000-0000-4000-8000-000000000010/ranking: authorized fictional employer only; sorts exact overallScore descending, stable fixture ID tie-break. All three fixture applicants remain visible; automaticRejection=false.
Responses preserve existing result: overallScore, componentScores, required/preferred/unspecified evidence, experience, seniority, requirementAnalysis, constraintAnalysis, documentCoverage, strengths/gaps/confirmedGaps. Wrapper confirmedMissing includes only existing contradicted status; insufficientEvidence includes unverified. Other uncertainty remains visible in full evidence; no stronger claim is inferred. Model namespace includes scoring/calibration identity. Scores are not hiring probabilities.
POST /research/admin/cache/reset?disable_embeddings=true: fictional employer administrator only; clears research-scoped cache and optionally disables embedding cache for benchmarking. POST /research/admin/invalidate/{fixture}: emits resume.updated on isolated Redis stream.
401 invalid/expired/missing JWT; 403 role/scope; 404 ownership/unknown fixture; 413 gateway body limit; 429 queue full/wait; 503 dependency/unavailable. Queue max 4, one entire model+persist pipeline, wait <=2s. Gateway timeout 25s; DB acquisition timeout2s. Research admin cache controls should only run when other demo/benchmark requests are idle.
''',
      'SYSTEM_ARCHITECTURE.vi.md':'''# Research stack
Browser candidate/employer fixture UI → Nginx gateway → FastAPI research_stack → frozen e5_server.analyze + Matching storage helpers → isolated PostgreSQL16/pgvector and Redis7.4.2. Single Uvicorn worker/model, process request semaphore, bounded queue. No scorer/threshold/weight modification.
Uses original migrations 001/002/003 only on disposable tmpfs database. Existing BiGRU vector128 schema retained; E5 documents/requirement/evidence parts384. Cosine <=> and exact search; corpus of four entities does not justify HNSW. Versioned metadata and unique constraints support idempotency; stale records marked invalidated. Recomputing the same fictional document restores the exact matching version/hash to active in the research wrapper.
Redis results are keyed by model/scoring/calibration namespace, actor ID, fixture and input hash; auth/ownership precedes cache access. PostgreSQL results include user/resume/job/model/input identities. Resume.updated events invoke existing document/part invalidation; research subscriber supervises recovery after Redis outage. Raw fixture text is only fictional and displayed as intended, request logs omit CVs/tokens. Healthcheck paths overridden for research gateway port80.
No host PG/Redis ports, no production database/secrets. Stack is locally scoped and uses existing pinned images, no new dependency installs or new image build. Existing microservices, production APIs/migrations and RC1 code remain unchanged. Existing frontend business flows are preserved; research has an isolated browser entry point rather than enabling real applicant matching.
''',
      'DEMO_GUIDE.vi.md':'''# Chạy demo
Từ repository root: docker compose -f compose.research.yaml up -d --pull never
Chờ: curl --fail http://127.0.0.1:8011/ready
Mở http://127.0.0.1:8011. Chế độ Ứng viên chọn một trong ba CV hư cấu, nhấn Đánh giá CV, xem điểm mạnh, confirmed contradiction và insufficient evidence, mở chi tiết thành phần điểm. Chế độ Nhà tuyển dụng hiển thị cả ba applicants theo điểm hiện hữu; không tự động loại ai.
Đây là local fictional session picker, không nhập CV hoặc credentials thật. PostgreSQL tmpfs và Redis không persistence; docker compose -f compose.research.yaml down chỉ xóa stack nghiên cứu tạm. Khi muốn giữ dữ liệu cho kiểm tra, không chạy down. Thay đổi source Python bind-mount cần docker compose -f compose.research.yaml restart matching.
''',
      'REPRODUCIBILITY.md':'''# Reproduction
Run from /home/htung/job-portal.
1. PYTHONPATH=ml-service python3 ml-service/freeze_research_integration.py
2. docker compose -f compose.research.yaml up -d --pull never
3. curl --fail http://127.0.0.1:8011/ready (startup approximately 15s).
4. python3 ml-service/research_integration_validate.py
5. PYTHONPATH=ml-service python3 ml-service/research_security_validate.py
6. PYTHONPATH=ml-service python3 ml-service/research_outage_validate.py (only isolated fixture dependencies are stopped/restarted).
7. PYTHONPATH=ml-service python3 ml-service/research_cold_start.py (run after other checks finish, not concurrently).
8. bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=t0-final open http://127.0.0.1:8011 --config=microservices/matching-service/research_playwright.json
9. bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=t0-final snapshot
10. bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=t0-final run-code "$(cat microservices/matching-service/research_browser_flow.js)"
11. PYTHONPATH=ml-service /tmp/jobportal-dataset-v3-pytest/bin/python -m pytest -q ml-service/test_t0_fp_optimization.py ml-service/test_e5_metrics_v2.py ml-service/test_dataset_v3.py microservices/matching-service/test_contract.py
12. npm run build; npm run lint
13. PYTHONPATH=ml-service python3 ml-service/research_integration_report.py
Playwright config references the already-installed Chromium binary; change only executablePath for another machine. Desktop/tablet/mobile are responsive viewport checks at1440x900/768x1024/390x844, not claims of physical-device/Safari coverage. Screenshots under output/playwright. pytest environment is temporary and existing; dependencies were not changed for this task. Research Compose uses existing images; IMAGE_IDENTITIES.json verifies exact image IDs. If tags point elsewhere, freeze check must fail.
Never pass any locked file to any command. No tuning or training required. Historical reports and rejected candidates remain immutable.
''',
      'FINAL_RESEARCH_REPORT.vi.md':f'''# Final research freeze và integration
Final state: **RESEARCH_DEMO_LIMITED**. Functional fictional research flows run successfully; unchanged HTTP latency gate fails on uncached/load tests, so criteria chưa đạt đầy đủ để claim RESEARCH_DEMO_READY. Production **BLOCKED**, CVJD_MATCHING_ENABLED=false. Dataset **SYNTHETIC_RESEARCH_LIMITED**, real acquisition **DATASET_BLOCKED**.
Exactly one frozen model: pretrained multilingual-e5-small T0, revision614241f622f53c4eeff9890bdc4f31cfecc418b3, 384 dimensions; 0.6 requirement +0.4 rule with existing missing-component renormalization, contradiction cap0.49, explicit hard cap0.35, threshold0.4216027202606201. FROZEN_RESEARCH_MODEL.json references exact original weights/tokenizer/calibration and RC1 implementation hashes. No weights, scoring or gates changed.
Development evidence remains 576 cases/64 groups: TP/TN/FP/FN279/254/42/1; Macro F1 0.925206; precision0.869159; recall0.996429; pairwise0.885714; NDCG0.985801; seniority0.842105. These weak-label development numbers are not real hiring accuracy. Official pairwise/seniority/T0 neural gates remain FAIL.
Rejected history: T1–T3 not selected by dominance gates; later nested calibration/scoring search did not resolve ranking/seniority. Dataset cleaning left2 document and487 requirement triplets, so fine-tuning skipped. T0-FP-OPT mandatory cap reduced42→38 FP but increased1→21 FN, Macro F1 fell0.925206→0.897569, pairwise0.885714→0.875446. Evidence/seniority/threshold experiments offered no defensible improvement. No further optimization performed.
Live integration: {sum(t['pass'] for t in integration['tests'])}/{len(integration['tests'])} PASS. Security: {sum(t['pass'] for t in security)}/{len(security)} PASS. Regression: 28 tests PASS. Frontend build PASS9.92s, lint0 errors/6 pre-existing warnings. Browser responsive candidate/learning/employer/evidence flows and error state documented in PLAYWRIGHT_RESULTS.json. Error UI uses an explicit simulated503; normal flows use actual gateway/DB/Redis/model.
Dependency outage: Redis down gives readiness503; explicit uncached inference can still compute/persist through PG and returns200. PG down gives readiness503 and uncached503. After recovery inference200 and active vectors restored. Initial outage diagnostics were preserved, including a recovery503 observed while a restart overlapped; final dependency checks run sequentially and succeed. Logs tested for raw fixture and bearer leakage.
Resource/HTTP: cold restart {cold['restart_to_gateway_ready_seconds']:.3f}s; process peak {vm['VmHWM']/1024:.2f}MiB, swap{vm['VmSwap']}KiB. See PERFORMANCE_REPORT for actual p50/p95/p99 and rejection counts. Uncached latency gate FAIL even at concurrency1 in final bounded sample. No gate relaxation or performance certification from small fixtures.
Remaining blocker: HTTP p95<=500ms across required uncached loads is not met on this CPU allocation. Three short fictional fixtures and n=8 per cell also limit representative performance/privacy assurance. Physical mobile devices, real user CVs, full production upstream services and production deployment are outside this isolated demo; arbitrary CV upload remains intentionally unavailable. No independent benchmark or manual labels created.
RC1 and historical manifests verified before/after; Locked state COMPLETE/evaluations=1 unchanged, no locked content/labels/predictions read. Keep production disabled; demonstrate locally with limitations shown. No CI/CD, commit or push.
'''
    }
    for name,body in docs.items():(OUT/name).write_text(body+'\n')
    selected=json.loads((OUT/'FROZEN_RESEARCH_MODEL.json').read_text())
    (OUT/'MODEL_CARD.md').write_text('# Final research T0\n'+docs['FINAL_RESEARCH_REPORT.vi.md'].split('Rejected history:')[0])
    (OUT/'DATASET_CARD.md').write_text('# Dataset status\nSYNTHETIC_RESEARCH_LIMITED; real acquisition DATASET_BLOCKED. Existing synthetic/weak labels only. This task uses three pre-existing fictional UI fixtures, creates no benchmark/training examples. Historical counts and leakage audit remain in research-prototype-v1. No new acquisition/augmentation/manual annotation.\n')
    tracked=[ROOT/p for p in ('compose.research.yaml','microservices/matching-service/research_stack.py','microservices/matching-service/research_stack.html','microservices/matching-service/research_nginx.conf','microservices/matching-service/research_playwright.json','microservices/matching-service/research_browser_flow.js','ml-service/freeze_research_integration.py','ml-service/research_integration_validate.py','ml-service/research_outage_validate.py','ml-service/research_security_validate.py','ml-service/research_cold_start.py','ml-service/research_integration_report.py')]
    files=[{'path':str(p.relative_to(ROOT)),'sha256':sha256_file(p)} for p in tracked]
    files.extend({'path':str(p.relative_to(ROOT)),'sha256':sha256_file(p)} for p in sorted(OUT.iterdir()) if p.is_file() and p.name!='PROVENANCE_MANIFEST.json')
    files.extend({'path':str(p.relative_to(ROOT)),'sha256':sha256_file(p)} for p in sorted((ROOT/'output/playwright').glob('t0-final-*.png')))
    (OUT/'PROVENANCE_MANIFEST.json').write_text(json.dumps({'state':'RESEARCH_DEMO_LIMITED','files':files,'locked_state':selected['locked_state']},indent=2))
    print(json.dumps({'state':'RESEARCH_DEMO_LIMITED','gates':gates,'files':len(files)}))


if __name__=='__main__':main()
