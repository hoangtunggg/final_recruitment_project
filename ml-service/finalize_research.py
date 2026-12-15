"""Reproduce synthetic research artifacts using an explicit development-only allowlist."""
import csv
import json
import math
from collections import Counter
from pathlib import Path

from dataset_v3_core import normalize_text, normalized_hash, sha256_file, tokens, jaccard
from e5_dataset_audit_v2 import text_stats, role_coverage
from e5_metrics_v2 import classification, ranking, evaluate

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'artifacts-e5/research-prototype-v1'


def save(name, value):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    frozen = ROOT / 'artifacts-e5/final-candidate/release-candidate-manifest.json'
    assert sha256_file(frozen) == '7059a87bce5355847d15ff6802e9babcec4ac3c00077e4c2814d83d8157c4c9b'
    manifest = json.loads(frozen.read_text())
    for name, expected in manifest['implementation_sha256'].items():
        assert sha256_file(ROOT.parent / name) == expected, name
    data = ROOT / 'artifacts-e5/domain-v3'
    source_manifest = json.loads((data / 'dataset-manifest.json').read_text())
    stats, leakage = {}, {}
    for task in ('document', 'requirement'):
        loaded = {}
        for split in ('train', 'dev'):
            name = f'{task}-{split}.jsonl'
            path = data / name
            assert sha256_file(path) == source_manifest['files'][name]['sha256']
            rows = [json.loads(line) for line in path.read_text().splitlines() if line]
            loaded[split] = rows
            stats[name] = {'rows': len(rows), 'groups': len({r['source_group'] for r in rows}),
                'unique_jd_anchors': len({normalized_hash(r['anchor']) for r in rows}),
                'unique_cv_or_evidence_texts': len({normalized_hash(r[k]) for r in rows for k in ('positive','negative')}),
                'negative_status': dict(Counter(r.get('negative_status') for r in rows)),
                'text': text_stats(rows), 'sha256': sha256_file(path),
                'invalid': sum(any(not isinstance(r.get(k), str) or not r[k].strip() for k in ('anchor','positive','negative')) for r in rows),
                'occupation_heuristic': role_coverage(rows) if task == 'document' else None}
        dev_texts = {normalized_hash(r[k]) for r in loaded['dev'] for k in ('positive','negative')}
        removed, clean, seen = [], [], set()
        for row in loaded['train']:
            row = dict(row)
            for key in ('anchor','positive','negative'): row[key] = normalize_text(row[key])
            key = tuple(normalized_hash(row[k]) for k in ('anchor','positive','negative'))
            reason = None
            if key in seen: reason = 'exact_duplicate'
            elif key[1] == key[2]: reason = 'conflicting_evidence'
            elif key[1] in dev_texts or key[2] in dev_texts: reason = 'development_evidence_overlap'
            elif task == 'document' and any(jaccard(tokens(row['anchor']),tokens(d['anchor'])) >= .8 for d in loaded['dev']):
                reason = 'development_anchor_jaccard_ge_0_80'
            if reason: removed.append({'id': row['id'], 'reason': reason}); continue
            seen.add(key); clean.append(row)
        target = OUT / 'dataset' / f'{task}-train.jsonl'; target.parent.mkdir(exist_ok=True)
        target.write_text(''.join(json.dumps(r, ensure_ascii=False, sort_keys=True)+'\n' for r in clean))
        leakage[task] = {'group_overlap': len({r['source_group'] for r in loaded['train']} & {r['source_group'] for r in loaded['dev']}),
                         'removed': removed, 'before': len(loaded['train']), 'after': len(clean),
                         'after_groups':len({r['source_group'] for r in clean}),
                         'shared_requirement_terms_are_not_document_identity': True,
                         'template_disjoint_certified': False}
    save('DATASET_STATISTICS.json', stats); save('LEAKAGE_REPORT.json', leakage)
    calibration = json.loads((ROOT / 'artifacts-e5/final-candidate/calibration.json').read_text())
    results = []
    training=[json.loads(line) for line in (data/'document-train.jsonl').read_text().splitlines()]
    bags=[tokens(r[k]) for r in training for k in ('anchor','positive','negative')]
    df=Counter(t for bag in bags for t in bag)
    idf={t:math.log((1+len(bags))/(1+n))+1 for t,n in df.items()}
    lexical=[]
    for line in (ROOT/'artifacts-e5/data/dev.jsonl').read_text().splitlines():
        r=json.loads(line); a,b=tokens(r['cv']),tokens(r['jd'])
        norm=math.sqrt(sum(idf.get(t,1)**2 for t in a)*sum(idf.get(t,1)**2 for t in b))
        lexical.append({'label':r['label'],'grade':r['grade'],'ranking_group':r['jd_group'],
                        'score':sum(idf.get(t,1)**2 for t in a&b)/norm if norm else 0})
    c=classification(lexical,.5); rank=ranking(lexical)
    results.append({'model':'lexical','method':'binary_tf_idf_cosine',**{k:c[k] for k in ('macro_f1','positive_f1','positive_precision','positive_recall','fp','fn')},
                    'pairwise':rank['tie_aware_pairwise_accuracy'],'ndcg':rank['ndcg'],'seniority_accuracy':None,
                    'protocol':'train-only IDF; fixed 0.5 uncalibrated control; same development groups'})
    for model in ('T0','T1','T2','T3'):
        rows = json.loads((ROOT / f'artifacts-e5/kaggle-results/run-002/development/{model}-dev.json').read_text())['predictions']
        hybrid = evaluate(rows, calibration)
        save(f'metrics/{model}-hybrid.json',hybrid)
        for method in ('hybrid','neural','rule','requirement'):
            if method == 'hybrid': c, rank = hybrid['classification'], hybrid['ranking']
            else:
                threshold = calibration['hybrid_threshold'] if method == 'rule' else calibration.get(f'{method}_threshold',.5)
                c = classification(rows,threshold,method); rank = ranking(rows,method)
            results.append({'model':model,'method':method,**{k:c[k] for k in ('macro_f1','positive_f1','positive_precision','positive_recall','fp','fn')},
                            'pairwise':rank['tie_aware_pairwise_accuracy'],'ndcg':rank['ndcg'],
                            'seniority_accuracy':hybrid['seniority_gap']['accuracy'] if method=='hybrid' else None,
                            'protocol':'cached domain-v3 development; frozen component thresholds; no retuning'})
    for name in ('BASELINE_COMPARISON.csv','OPTIMIZATION_EXPERIMENTS.csv','EXPERIMENT_RESULTS.csv'):
        with (OUT/name).open('w') as f:
            writer=csv.DictWriter(f,fieldnames=list(results[0])); writer.writeheader(); writer.writerows(results)
    save('selected-artifact-manifest.json',{'selection':'T0 pretrained E5 + frozen requirement/rule scoring and hard constraint cap',
         'status':'SELECTED_RESEARCH_ONLY','production':'BLOCKED','source_manifest_sha256':sha256_file(frozen),
         'calibration':calibration,'model':manifest['model'],'independent_holdout_available':False,
         'fine_tuning':'SKIPPED: template independence not certified; filtered training pool reduced; no justified representation experiment'})
    save('preprocessing-config.json',{'source_revision':source_manifest['base_revision'],'normalization':'NFC',
         'anchor_jaccard_threshold':.8,'split_policy':'preserve development; filter train only','seed':42,
         'label_origin':'synthetic/rule-authored','human_reviewed':False})
    print(json.dumps({'dataset':leakage,'baseline_rows':len(results)},default=str))


if __name__ == '__main__': main()
