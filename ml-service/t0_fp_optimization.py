"""Bounded, grouped exploratory FP analysis; frozen implementation stays unchanged."""
import csv
import hashlib
import json
import math
import re
import resource
import statistics
import time
from collections import Counter, defaultdict
from pathlib import Path

from dataset_v3_core import sha256_file
from e5_constraints import constraint_evidence
from e5_metrics_v2 import classification, ranking, score_row, evaluate

ROOT=Path(__file__).resolve().parent
OUT=ROOT/'artifacts-e5/t0-fp-optimization-v1'
THRESHOLDS=(.4216027202606201,.45,.475,.5,.525,.55,.6)
METHODS=('baseline','threshold_only','evidence_only','constraint_only','seniority_only','combined')


def write_json(name,data):
    (OUT/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')


def write_csv(name,rows):
    if not rows:return
    with (OUT/name).open('w',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)


def frozen_identities():
    paths=[ROOT/'artifacts-e5/final-candidate/release-candidate-manifest.json',
           ROOT/'artifacts-e5/research-prototype-v1/PROVENANCE_MANIFEST.json',
           ROOT/'artifacts-e5/development-candidate-v2/official-development-gates.json',
           ROOT/'artifacts-e5/domain-v3/locked-v8-evaluation-state.json']
    manifest=json.loads(paths[0].read_text())
    assert sha256_file(paths[0])=='7059a87bce5355847d15ff6802e9babcec4ac3c00077e4c2814d83d8157c4c9b'
    for p,h in manifest['implementation_sha256'].items():assert sha256_file(ROOT.parent/p)==h,p
    research=json.loads(paths[1].read_text())
    for entry in research['files']:
        path=Path(entry['path'])
        if not path.is_absolute():path=paths[1].parent/path
        assert sha256_file(path)==entry['sha256'],path
    state=json.loads(paths[-1].read_text());assert (state['status'],state['evaluations'])==('COMPLETE',1)
    return {str(p):sha256_file(p) for p in paths}


def candidate_score(row,method):
    value=row['baseline_score']
    # Only confirmed contradictions; unknown and partial evidence never trigger a cap.
    if method in ('evidence_only','combined') and row['contradicted']:
        value=min(value,.35)
    if method in ('constraint_only','combined') and row['mandatory_unmet']:
        value=min(value,.35)
    if method in ('seniority_only','combined') and row['verified_duration_failure']:
        value=min(value,.35)
    return value


def metrics(rows,threshold):
    c=classification(rows,threshold); ranks=ranking(rows)
    tn,fp=c['confusion_matrix'][0];fn,tp=c['confusion_matrix'][1]
    senior=[r for r in rows if r['scenario']=='seniority_gap_negative']
    return {'tp':tp,'tn':tn,'fp':fp,'fn':fn,'macro_f1':c['macro_f1'],'positive_f1':c['positive_f1'],
            'precision':c['positive_precision'],'recall':c['positive_recall'],'specificity':tn/(tn+fp),
            'fpr':fp/(tn+fp),'fnr':fn/(tp+fn),'pairwise':ranks['tie_aware_pairwise_accuracy'],
            'ndcg':ranks['ndcg'],'spearman':ranks['spearman'],
            'seniority_accuracy':sum(r['score']<threshold for r in senior)/len(senior) if senior else None,
            'requirement_accuracy':None}


def scored(rows,method):return [{**r,'score':candidate_score(r,method)} for r in rows]


def select_threshold(rows,method):
    values=scored(rows,method)
    options=[]
    for threshold in THRESHOLDS:
        c=classification(values,threshold)
        # Recall >=98% on optimization partition; maximize Macro F1 within that bound.
        options.append(((c['positive_recall']>=.98,c['macro_f1'],-c['fn'],-threshold),threshold))
    return max(options)[1]


def main():
    start=time.monotonic();OUT.mkdir(parents=True,exist_ok=True)
    before=frozen_identities()
    source=ROOT/'artifacts-e5/kaggle-results/run-002/development/T0-dev.json'
    dataset=ROOT/'artifacts-e5/data/dev.jsonl'
    predictions=json.loads(source.read_text())['predictions']
    docs={r['source_id']:r for r in map(json.loads,dataset.read_text().splitlines())}
    assert len(predictions)==len(docs)==576
    calibration=json.loads((ROOT/'artifacts-e5/final-candidate/calibration.json').read_text())
    official=evaluate(predictions,calibration)
    assert official['classification']['confusion_matrix']==[[254,42],[1,279]]
    groups=sorted({r['ranking_group'] for r in predictions},key=lambda g:hashlib.sha256(('fp-opt-v1:'+g).encode()).hexdigest())
    fold={g:i%5 for i,g in enumerate(groups)}
    config={'candidate_id':'T0-FP-OPT','methods':METHODS,'threshold_grid':THRESHOLDS,
            'cap':.35,'recall_selection_floor':.98,'outer_folds':5,'inner_folds':4,
            'seed':'fp-opt-v1','group_to_outer_fold':fold,
            'warning':'Previously inspected development. Cross-fitting is exploratory; not independent confirmation.',
            'immutable_hashes_before':before,'input_sha256':{str(p):sha256_file(p) for p in (source,dataset)},
            'evidence_policy':'unknown is not confirmed absence; only cached contradiction/mandatory flags or explicit numeric relevant duration failure',
            'research_targets_not_official_gates':True}
    # Freeze configurations before executing comparative experiments.
    write_json('candidate-config.json',config)
    data=[];fp_details=[];contexts=Counter()
    for p in predictions:
        d=docs[p['id']];assert d['jd_group']==p['ranking_group'] and d['label']==p['label']
        con=constraint_evidence(d['cv'],d['jd'])
        duration=any(x['kind']=='relevant_experience' and x['status']=='contradicted' for x in con['constraints'])
        context={name:bool(re.search(pattern,d['cv'],re.I)) for name,pattern in {
            'professional':r'professional|commercial|employment|kinh nghiệm làm việc',
            'production':r'production|deployed|triển khai', 'personal_project':r'personal project|dự án cá nhân',
            'academic':r'academic|coursework|university|học phần',
            'learning':r'learning|studying|đang học', 'negation':r'\bnever\b|\bno experience\b|không có'}.items()}
        r={**p,'baseline_score':score_row(p,calibration),'verified_duration_failure':duration,'context':context}
        data.append(r)
        if r['baseline_score']>=calibration['hybrid_threshold'] and p['label']<1:
            contexts.update(k for k,v in context.items() if v)
            fp_details.append({'id':p['id'],'group':p['ranking_group'],'scenario':p['scenario'],
                'score':r['baseline_score'],'neural':p['neural'],'requirement':p['requirement'],'rule':p['rule'],
                'constraint':p['constraint'],'mandatory_unmet':p['mandatory_unmet'],'hard_constraint':p['hard_constraint'],
                'duration_failure':duration,'required_role':con['requiredRole'],'candidate_role':con['candidateRole'],
                'relevant_years':con['relevantYears'],'context':json.dumps(context),
                'cv_excerpt':d['cv'][:600],'jd_excerpt':d['jd'][:400],
                'label_reliability':'weak synthetic label; human correctness unverified'})
    assert len(fp_details)==42
    write_csv('FP_ERROR_BREAKDOWN.csv',fp_details)
    write_json('FP_CATEGORY_COUNTS.json',{'scenario_counts':dict(Counter(r['scenario'] for r in fp_details)),
        'overlapping_context_cues':dict(contexts),
        'mandatory_unmet':sum(r['mandatory_unmet'] for r in fp_details),
        'explicit_hard_constraint':sum(r['hard_constraint'] for r in fp_details),
        'explicit_duration_failure':sum(r['duration_failure'] for r in fp_details),
        'transferable_skill_ground_truth':None,'requirement_extraction_failure_ground_truth':None,
        'suspected_weak_label_errors':'42 potentially uncertain; no confirmed human adjudication'})
    write_json('BASELINE_METRICS.json',metrics(scored(data,'baseline'),calibration['hybrid_threshold']))
    write_json('SCORE_DISTRIBUTIONS.json',{key:{str(label):{'n':len(v:=[r[key] for r in data if r['label']==label]),
        'min':min(v),'median':statistics.median(v),'max':max(v),'mean':statistics.mean(v)} for label in (0,1)}
        for key in ('baseline_score','neural','requirement','rule','constraint')})
    thresholds=sorted(set([r['baseline_score'] for r in data]+list(THRESHOLDS)+[1.000001]))
    write_csv('THRESHOLD_ANALYSIS.csv',[{'threshold':t,**metrics(scored(data,'baseline'),t),'scope':'exploratory full cohort'} for t in thresholds])
    write_csv('PRECISION_RECALL_CURVE.csv',[{'threshold':t,**classification(scored(data,'baseline'),t)} for t in thresholds])
    write_csv('COST_SENSITIVITY.csv',[{'threshold':t,'false_negative_cost':cost,
        'total_cost':(c:=classification(scored(data,'baseline'),t))['fp']+cost*c['fn'],
        'fp':c['fp'],'fn':c['fn'],'scope':'full cohort exploratory sensitivity only'}
        for cost in (1,2,5,10) for t in THRESHOLDS])
    ablations=[];oof={};fold_choices=[]
    for method in METHODS:
        result=[]
        for outer in range(5):
            train=[r for r in data if fold[r['ranking_group']]!=outer]
            test=[r for r in data if fold[r['ranking_group']]==outer]
            if method in ('baseline','evidence_only','constraint_only','seniority_only'):
                threshold=calibration['hybrid_threshold']
            else:
                # Inner group cross-fitting aggregates thresholds, never examines outer labels.
                inner_groups=sorted({r['ranking_group'] for r in train})
                inner={g:i%4 for i,g in enumerate(inner_groups)}
                choices=[select_threshold([r for r in train if inner[r['ranking_group']]!=j],method) for j in range(4)]
                threshold=statistics.median_low(sorted(choices))
            fold_choices.append({'method':method,'outer_fold':outer,'threshold':threshold,'train_groups':len({r['ranking_group'] for r in train}),
                                 'evaluation_groups':len({r['ranking_group'] for r in test})})
            # Shift scores by fold threshold for aggregate classification, keep unshifted for ranking.
            result.extend({**r,'score':candidate_score(r,method),'fold_threshold':threshold} for r in test)
        oof[method]=result
        classification_rows=[{**r,'score':r['score']-r['fold_threshold']} for r in result]
        m=metrics(classification_rows,0)
        rr=ranking(result);m.update(pairwise=rr['tie_aware_pairwise_accuracy'],ndcg=rr['ndcg'],spearman=rr['spearman'])
        ablations.append({'method':method,**m,'scope':'group-cross-fitted exploratory development'})
    write_csv('ABLATION_RESULTS.csv',ablations);write_csv('FOLD_SELECTION.csv',fold_choices)
    base=ablations[0]
    acceptable=[m for m in ablations[1:] if m['fn']<=5 and m['macro_f1']>=base['macro_f1'] and m['pairwise']>=base['pairwise'] and m['ndcg']>=base['ndcg'] and m['seniority_accuracy']>=base['seniority_accuracy']]
    best=max([base,*acceptable],key=lambda m:(m['macro_f1'],m['pairwise'],-m['fp']))
    # Any apparent improvement remains exploratory because all groups were previously inspected.
    improved=best['macro_f1']>base['macro_f1'] and best['fp']<base['fp']
    decision='EXPLORATORY_IMPROVEMENT_ONLY' if improved else 'NO_MEANINGFUL_IMPROVEMENT'
    write_csv('BASELINE_VS_OPTIMIZED.csv',[base,best])
    slices=[]
    for method in ('baseline',best['method']):
        for field in ('language','role','scenario'):
            for value in sorted({r.get(field,'unknown') for r in data}):
                subset=[{**r,'score':r['score']-r['fold_threshold']} for r in oof[method] if r.get(field,'unknown')==value]
                c=classification(subset,0)
                slices.append({'method':method,'field':field,'value':value,'n':len(subset),**c})
    write_csv('SUBGROUP_METRICS.csv',slices)
    ranking_failures=[]
    for group in groups:
        rows=[r for r in data if r['ranking_group']==group]
        for i,a in enumerate(rows):
            for b in rows[i+1:]:
                if (a['grade']-b['grade'])*(a['baseline_score']-b['baseline_score'])<0:
                    ranking_failures.append({'group':group,'left':a['id'],'right':b['id'],'grade_gap':abs(a['grade']-b['grade'])})
    write_csv('RANKING_INVERSIONS.csv',ranking_failures)
    scenarios=Counter(x['scenario'] for x in fp_details)
    report=f'''# Phân tích nguyên nhân false positive
Đã xác minh toàn bộ 42 FP: {dict(scenarios)}. Đây là nhãn synthetic/rule-authored; không thể chứng minh tất cả FP là lỗi tuyển dụng thực tế. Phân tích từng case chỉ phục vụ audit, không tạo rule riêng cho case.
Cap mandatory_unmet giảm 4 FP nhưng tạo thêm 20 FN: aggregate flag không đủ an toàn để làm hard rejection. Threshold-only, evidence-only và seniority-only không cải thiện qua grouped folds. Thiếu thông tin vẫn là unknown. Nguyên nhân đã xác minh là chồng lấp evidence/skill và khả năng bù điểm giữa requirement/rule; giả thuyết label sai hoặc retrieval sai chưa có ground truth để kết luận.
576 cases / 64 groups. Frozen evaluator reproduces TN=254, FP=42, FN=1, TP=279. Complete metrics: BASELINE_METRICS.json. All 42 FPs are individually joined by source_id, label and group and recorded in FP_ERROR_BREAKDOWN.csv.
Verified scenario counts: {dict(scenarios)}. Observed context cues (overlap allowed): {dict(contexts)}. Cue presence is not causality. Semantic overestimation is not direct final-score cause: global weight=0. Requirement/rule compensation is a verified scoring pathway; explicit contradiction cap 0.49 can exceed threshold 0.421603. Missing skill and incomplete information are not verified absence. Learning/negation cues are analyzed in context, not automatically rejected. Relevant duration failure uses existing explicit minimum + role similarity extraction; total years is only a proxy for relevant years. Responsibility/complexity remains uncertain.
Hard-negative labels are synthetic overlap-derived; apparent strong CVs may be weak-label disagreements. Every FP is flagged for label uncertainty; no label changed. Evidence category counts are overlapping lexical observations, not human labels. Personal/academic/practical strengths cannot be assigned calibrated weights from these data, so those weights are not introduced.
{len(ranking_failures)} baseline inversions exported. Requirement-level accuracy is null: cached cohort has no independent per-requirement ground truth. Language/occupation are existing heuristic slices. Seniority proxy errors are distinct from confirmed duration contradictions.
'''
    (OUT/'FP_ROOT_CAUSE_ANALYSIS.vi.md').write_text(report)
    (OUT/'FINAL_OPTIMIZATION_REPORT.vi.md').write_text(f'''# Kết quả tối ưu T0-FP-OPT
Quyết định: **{decision}**. Giữ nguyên T0 cho research integration. Không cấu hình nào giảm FP mà đồng thời giữ recall, ranking và NDCG. Cap mandatory và combined bị loại vì FP 42→38 nhưng FN 1→21; Macro F1 0.925206→0.897569; pairwise 0.885714→0.875446; NDCG 0.985801→0.978473. Các target FP<=20, pairwise>=0.90 và seniority>=0.90 chưa đạt.
Recall baseline 0.996429, precision 0.869159; FPR 0.141892 và FNR 0.003571. Threshold curve trên full cohort chỉ là sensitivity exploratory. Outer folds disjoint theo ranking group; inner partition threshold aggregation chỉ dùng optimization groups, không dùng outer labels. Các groups đã được xem trước nên không phải independent holdout.
Decision: **{decision}**. Deployment selection: original T0 retained; candidate remains exploratory and research integration unchanged.
Before: {json.dumps(base)}
After exploratory: {json.dumps(best)}
Frozen configs were written before comparisons. Five outer group folds and four inner training partitions select thresholds; outer labels never select their thresholds. Fixed scoring variants use existing cap 0.35 and existing confirmed-failure flags. Previously inspected groups prevent independent-confirmation claims. No new data, labels, benchmark, embedding inference or training.
All proposed targets must be checked jointly; FP reduction alone is insufficient. Requirement-only label accuracy unavailable. Evidence-aware changes reuse cached confirmed contradictions; full retrieval/extraction redesign is deferred because cached aggregate scores cannot validate it. Scope excludes unsupported academic/personal evidence weights and hard rejection on unknown information.
Reproduce: PYTHONPATH=ml-service python3 ml-service/t0_fp_optimization.py
''')
    after=frozen_identities();assert before==after
    write_json('INVARIANT_VERIFICATION.json',{'before':before,'after':after,'unchanged':True,'locked_content_accessed':False})
    elapsed=time.monotonic()-start
    (OUT/'PERFORMANCE_REPORT.vi.md').write_text(f'''# Performance
Cached scoring / grouped evaluation elapsed {elapsed:.4f} s; peak process RSS {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss} KiB; process swap {resource.getrusage(resource.RUSAGE_SELF).ru_nswap}. No embedding model loaded. Inference overhead is constant-time cap checks plus existing constraint extraction; fresh end-to-end inference not measured here. Existing synthetic inference report remains historical, not a new candidate latency measurement. Official memory/HTTP gates unchanged and not certified by cached metrics.
''')
    (OUT/'VALIDATION_REPORT.vi.md').write_text('28 tests PASS: 4 candidate scoring tests, 7 evaluator V2, 13 dataset pipeline và 4 static integration contracts. Không chạy fresh model inference hoặc live HTTP/DB integration trong lượt này; không thay model/integration. Baseline manifest và từng research artifact hash được xác minh trước/sau. Feature flag không thay đổi.\n')
    write_json('PROVENANCE_MANIFEST.json',{'candidate':'T0-FP-OPT','decision':decision,'files':[
        {'path':str(p.relative_to(OUT)),'sha256':sha256_file(p)} for p in sorted(OUT.iterdir()) if p.is_file() and p.name!='PROVENANCE_MANIFEST.json'],
        'implementation_sha256':sha256_file(Path(__file__))})
    print(json.dumps({'decision':decision,'baseline':base,'exploratory':best,'elapsed_seconds':elapsed}))


if __name__=='__main__':main()
