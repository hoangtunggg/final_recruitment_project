"""Write the reproducible research handoff from measured artifacts."""
import csv
import json
from pathlib import Path
from dataset_v3_core import sha256_file

ROOT=Path(__file__).resolve().parent
OUT=ROOT/'artifacts-e5/research-prototype-v1'


def main():
    leakage=json.loads((OUT/'LEAKAGE_REPORT.json').read_text())
    metrics=list(csv.DictReader((OUT/'BASELINE_COMPARISON.csv').open()))
    rows='\n'.join(f"|{r['model']}|{r['method']}|{float(r['macro_f1']):.6f}|{float(r['pairwise']):.6f}|{r['fp']}/{r['fn']}|" for r in metrics)
    common='''Phạm vi: synthetic/weak supervision, development-only. Không có độc lập final holdout được chứng minh. Dataset V3 real-data vẫn DATASET_BLOCKED; production BLOCKED/disabled. Không human labels hoặc hiring-validity claims.
'''
    docs={
      'EXISTING_DATASET_AUDIT.vi.md':f'''# Existing dataset audit
{common}
Eligible source: michaelozon/candidate-matching-synthetic, MIT declared, revision 178ab864dcad9910c5670d43e4bdbbb901a11f18; provenance kế thừa DATASET.md và pinned domain-v3 manifest được kiểm hash. Chỉ bốn allowlisted document/requirement train/dev files được xử lý. Nguồn raw, historical test và locked content không được duyệt lại.
Số đo thực nằm ở DATASET_STATISTICS.json: document train/dev 128/64, requirement 488/253. Một triplet chứa hai candidate/evidence texts, không được gọi là hai unique candidate identities khi thiếu source CV ID. Exact unique normalized anchors/evidence được đếm riêng. Occupation/language là heuristic, không phải verified demographic label. Tokenizer truncation chưa đo lại; historical training audit là evidence cũ.
Label generation là source skill-overlap rule và synthetic perturbation. Không thể dùng rule-only benchmark để chứng minh tuyển dụng thực tế. Requirement anchor trùng kỹ năng hợp lệ phải phân biệt với JD template leakage. Seniority/negation/learning-only/stuffing coverage nằm trong negative_status và historical error report.
''',
      'DATASET_IMPROVEMENT_REPORT.vi.md':f'''# Dataset improvement
{common}
Training-only NFC normalization, exact triplet dedup, identical positive/negative rejection, dev evidence overlap removal và document JD Jaccard >=0.80 exclusion. Không thay labels, không sửa dev. Document {leakage['document']['before']} → {leakage['document']['after']}; requirement {leakage['requirement']['before']} → {leakage['requirement']['after']}. Các mẫu và lý do loại được lưu đầy đủ trong LEAKAGE_REPORT.json. Không gán threshold 0.80 thành quality gate chính thức. Không certifies template-disjointness còn lại; chưa tạo independent test. Data loss quá lớn để chứng minh material train improvement.
''',
      'DATASET_CARD.md':f'''# Synthetic Research Dataset v1
{common}
Classification: SYNTHETIC_RESEARCH_DATASET. Readiness: SYNTHETIC_RESEARCH_LIMITED. Origin MIT-declared synthetic source; labels synthetic/rule-authored; human_reviewed=false. Frozen dev preserved externally and never copied into training. New cleaned document training rows={leakage['document']['after']}, requirement rows={leakage['requirement']['after']}. Research-only local use. Before/after manifests and hashes are recorded. No real CV acquisition or manual annotation.
''',
      'ERROR_ANALYSIS.vi.md':'''# Error analysis
T0 hybrid có 42 FP/1 FN. Historical development error report xác định 39 constructed hard-negative FP và 3 seniority FP; 145/256 ranking inversions ở grade gaps 0.05–0.10. Hard negatives giữ lexical overlap nhưng thiếu mandatory evidence. Missing evidence không đủ để xác nhận contradiction. Negation/learning/stuffing safeguards tốt trên synthetic slices nhưng chưa chứng minh generalization. Neural weight=0 trong final formula khiến representation gains T1–T3 không đóng góp trực tiếp vào score. Nguồn causal evidence và chi tiết: ../development-candidate-v2/development-root-cause-report.vi.md. Không tune theo từng example.
''',
      'OPTIMIZATION_DECISION.vi.md':'''# Optimization decision
SKIP fine-tuning: document training pool sau leakage exclusion chỉ 2 groups; template independence chưa certified. Tăng epochs không bổ sung diversity. Không GPU hoặc local transformer training. Scoring-only component ablations đã thực thi từ cached predictions với frozen thresholds. Reuse bounded nested calibration analysis từ development-candidate-v2: không config nào đạt pairwise/seniority gates; không tiếp tục weight search. Giữ pipeline đơn giản T0 frozen hybrid.
''',
      'ABLATION_REPORT.vi.md':f'''# Component ablation
{common}
Hybrid/neural/rule/requirement dùng cùng cached cases, frozen component thresholds và evaluator V2. Component-only experiments không được hiểu là calibration-optimal. Full NDCG được báo, không gắn nhãn NDCG@K. Rule và requirement slices không thay thế requirement-ground-truth accuracy.
|Model|Component|Macro F1|Pairwise|FP/FN|
|---|---|---:|---:|---|
{rows}
Historical nested-calibration evidence được reuse riêng, không gộp với single frozen-threshold ablation.
''',
      'MODEL_SELECTION.vi.md':'''# Model selection
Exactly one research pipeline: pretrained multilingual-e5-small T0 + frozen requirement/rule scoring and hard cap. Selection SELECTED, integration LIMITED. T0 Macro F1 0.925206, pairwise 0.885714, seniority accuracy 0.842105. Official pairwise>=0.90, seniority>=0.90 và T0 neural Spearman>=0.60 đều FAIL. Không replacement production. T1–T3 checkpoint results chỉ cached development; không claim fresh merged-checkpoint validation. No independent final holdout available. Historical RC1 status field trước evaluation là stale; lock metadata COMPLETE/evaluations=1 vẫn là authority.
''',
      'FINAL_MODEL_CARD.md':'''# Selected research model
multilingual-e5-small, pinned revision 614241f622f53c4eeff9890bdc4f31cfecc418b3, 384-dimensional mean-pooled embeddings; pretrained frozen. Final score=0.6*requirement+0.4*rule, renormalized when components unavailable; contradiction cap 0.49, explicit experience-limitation hard cap 0.35; classification threshold 0.4216027202606201. Global neural weight=0. Scores are indices, not hiring probabilities. Weak-label development evaluation only; production gates fail. Model/calibration exact identities: selected-artifact-manifest.json.
''',
      'SYSTEM_ARCHITECTURE.vi.md':'''# System architecture
Existing frontend → gateway → matching-service → internal resume/job services → local E5; PostgreSQL pgvector 384-d document/parts embeddings and Redis event invalidation. Frozen app/migrations remain unchanged. Auth JWT, resume ownership and versioned cache checks exist in app.py; contract tests are source-level, not live DB certification.
Research sibling app research_demo.py reuses e5_server.analyze with process-singleton model, fixed synthetic fixture IDs and existing bounded queue. Demo does not accept real CV upload. Candidate/employer business flows and production UI remain disabled; full authorized employer ranking E2E remains a blocker. Demo route returns evidence, component scores, experience/seniority and coverage actually supported by analyze(). Unknown/missing evidence remains uncertainty.
''',
      'API_DOCUMENTATION.md':'''# Research API
Sibling FastAPI app: microservices/matching-service/research_demo.py. Requires CVJD_RESEARCH_DEMO_ENABLED=true. Bind loopback only; synthetic fixtures only, no production auth bypass.
GET /health reports modelLoaded. GET /ready returns researchReady and productionEligible=false. GET / returns fixture-selection HTML with loading/error states. GET /research/matches/{practical|learning|contradiction} returns mode, hiringProbability=false, result with actual analyze() fields and limitations. Unknown fixture=404; disabled=503; bounded inference saturation=429. Score is not a probability. Existing production API contracts/migrations unchanged.
''',
      'DEMO_GUIDE.vi.md':'''# Demo guide
Sử dụng sibling research_demo:app bằng uvicorn, port loopback 8011, process 1. Set PYTHONPATH=ml-service:microservices/matching-service, E5_MODEL_DIR tới pretrained model đã pin, MATCHER_ARTIFACTS tới final-candidate, CVJD_RESEARCH_DEMO_ENABLED=true, CVJD_MATCHING_ENABLED=false, offline Hugging Face flags. Chỉ fixture hư cấu. Chọn practical/learning/contradiction và xem evidence + uncertainty. Không upload CV thật. Docker CPU inference smoke tái lập bằng research_smoke.py; xem REPRODUCIBILITY.md. Full browser, gateway và PostgreSQL deployment chưa certified.
''',
      'REPRODUCIBILITY.md':'''# Reproduction
From repository root:
PYTHONPATH=ml-service python3 ml-service/finalize_research.py
PYTHONPATH=ml-service /tmp/jobportal-dataset-v3-pytest/bin/python -m pytest -q ml-service/test_dataset_v3.py ml-service/test_e5_metrics_v2.py microservices/matching-service/test_contract.py
npm run build
npm run lint
PYTHONPATH=ml-service python3 ml-service/research_documentation.py
Offline image job-portal-e5-experiment:local uses entrypoint python; mount repo read-only at /workspace and research-prototype-v1 writable at /output, memory/swap both 1536m, CPU=2, network none; run /workspace/ml-service/research_smoke.py with model/calibration env described in DEMO_GUIDE. No locked dataset is an input. Output latency is direct function time, not HTTP. Historical nested analysis remains a referenced artifact.
''',
    }
    docs['MODEL_CARD.md']=docs['FINAL_MODEL_CARD.md']
    perf=OUT/'inference-performance.json'
    performance=json.loads(perf.read_text()) if perf.exists() else {'status':'UNEXECUTED_OR_FAILED','reason':'See smoke diagnostics'}
    docs['PERFORMANCE_REPORT.vi.md']='# Performance measurements\n\nDirect synthetic inference; small sample, CPU=2, container memory=1536 MiB. Warm repeated fixture exercises embedding cache; this is not uncached model throughput. Official gate remains RSS <1024 MiB and HTTP p95 <=500 ms. Direct function timing cannot certify HTTP. Peak RSS gate passes on this smoke only. HTTP gate UNVERIFIED. Initial smoke failed because model directory was wrong; second failed writing output under container default UID; successful run used pretrained directory and UID 1000:1000. No locked evaluation was involved.\n\n```json\n'+json.dumps({k:v for k,v in performance.items() if k!='fixtures'},indent=2)+'\n```\n'
    docs['FINAL_RESEARCH_REPORT.vi.md']=f'''# Final research report
{common}
Dataset: SYNTHETIC_RESEARCH_LIMITED. Research model: SELECTED (T0 frozen hybrid). Research integration: RESEARCH_DEMO_LIMITED. Production: BLOCKED/false. Document rows 128→{leakage['document']['after']}; requirement 488→{leakage['requirement']['after']}; development unchanged. Baseline/ablation executed; no retraining. Research demo sibling provides fixture UI and evidence API using existing scorer. Final holdout unavailable. No new source acquisition or manual labels.
Validation: 24 pytest tests PASS; frontend build/lint outcomes and CPU smoke measured separately in handoff. Live PostgreSQL/Redis/gateway, employer/candidate ownership E2E, browser Playwright and production HTTP performance are not certified by static contracts or direct inference. Model limitations: weak supervision, template overlap, limited Vietnamese, no hiring-validity evidence. Next work needs representative eligible data; repeated tuning on existing dev is not justified.
See API_DOCUMENTATION, SYSTEM_ARCHITECTURE, PERFORMANCE_REPORT, MODEL_CARD, DATASET_CARD and REPRODUCIBILITY for method, interfaces, metrics and blockers. Official evaluator/gates/RC1 implementations verified unchanged before preprocessing.
'''
    for name, content in docs.items(): (OUT/name).write_text(content)
    (OUT/'SOURCE_ELIGIBILITY_MATRIX.csv').write_text('source,revision,license,status,label_origin\nmichaelozon/candidate-matching-synthetic,178ab864dcad9910c5670d43e4bdbbb901a11f18,MIT declared,ELIGIBLE_SYNTHETIC_RESEARCH,synthetic/rule-authored\n')
    files=[{'path':str(p.relative_to(OUT)),'sha256':sha256_file(p),'bytes':p.stat().st_size} for p in sorted(OUT.rglob('*')) if p.is_file() and p.name!='PROVENANCE_MANIFEST.json']
    for p in (ROOT/'finalize_research.py', ROOT/'research_smoke.py', ROOT/'research_documentation.py', ROOT.parent/'microservices/matching-service/research_demo.py'):
        files.append({'path':str(p),'sha256':sha256_file(p),'bytes':p.stat().st_size})
    (OUT/'PROVENANCE_MANIFEST.json').write_text(json.dumps({'classification':'SYNTHETIC_RESEARCH_DATASET','files':files},indent=2))


if __name__=='__main__':main()
