"""Development-only nested grouped audit over cached T0-T3 predictions."""
from __future__ import annotations
import argparse,hashlib,json,math,random,statistics,time,resource
from collections import Counter,defaultdict
from pathlib import Path
import numpy as np
from scipy.stats import spearmanr

CONFIGS={
 "R60_RULE40":(0.0,0.6,0.4),
 "N10_R50_RULE40":(0.1,0.5,0.4),
 "N10_R60_RULE30":(0.1,0.6,0.3),
 "N20_R50_RULE30":(0.2,0.5,0.3),
 "N20_R60_RULE20":(0.2,0.6,0.2),
}
ABLATIONS={"NEURAL_ONLY":(1.0,0.0,0.0),"REQUIREMENT_ONLY":(0.0,1.0,0.0),
           "RULE_ONLY":(0.0,0.0,1.0),**CONFIGS}

def score(row,weights,hard_cap=True):
    neural,requirement,rule=weights
    value=neural*row["neural"]+requirement*row["requirement"]+rule*row["rule"]
    if row.get("contradicted"):value=min(value,.49)
    if hard_cap and row.get("hard_constraint"):value=min(value,.35)
    return value

def macro(labels,predictions):
    values=[]
    for target in (False,True):
        tp=sum(y==target and p==target for y,p in zip(labels,predictions))
        fp=sum(y!=target and p==target for y,p in zip(labels,predictions))
        fn=sum(y==target and p!=target for y,p in zip(labels,predictions));den=2*tp+fp+fn
        values.append(2*tp/den if den else 0.0)
    return sum(values)/2

def best_threshold(rows,weights):
    scores=np.asarray([score(row,weights) for row in rows]);labels=np.asarray([row["label"]>=1 for row in rows],dtype=bool)
    values=np.unique(scores);candidates=np.concatenate(([values[0]-1e-12],(values[:-1]+values[1:])/2,[values[-1]+1e-12]))
    predictions=scores[:,None]>=candidates[None,:];truth=labels[:,None]
    tp=np.sum(predictions&truth,axis=0);fp=np.sum(predictions&~truth,axis=0);fn=np.sum(~predictions&truth,axis=0);tn=np.sum(~predictions&~truth,axis=0)
    positive=np.divide(2*tp,2*tp+fp+fn,out=np.zeros_like(tp,dtype=float),where=(2*tp+fp+fn)!=0)
    negative=np.divide(2*tn,2*tn+fp+fn,out=np.zeros_like(tn,dtype=float),where=(2*tn+fp+fn)!=0)
    return float(candidates[int(np.argmax((positive+negative)/2))])

def classification(items,margin_key="margin"):
    labels=[item["label"]>=1 for item in items];pred=[item[margin_key]>=0 for item in items]
    tn=sum(not y and not p for y,p in zip(labels,pred));fp=sum(not y and p for y,p in zip(labels,pred))
    fn=sum(y and not p for y,p in zip(labels,pred));tp=sum(y and p for y,p in zip(labels,pred))
    return {"macro_f1":macro(labels,pred),"confusion_matrix":[[tn,fp],[fn,tp]],"fp":fp,"fn":fn}

def ranking(items):
    groups=defaultdict(list)
    for item in items:groups[item["ranking_group"]].append(item)
    pairs=[];ndcgs=[]
    for group in groups.values():
        for index,left in enumerate(group):
            for right in group[index+1:]:
                delta=float(left["grade"])-float(right["grade"])
                if delta:
                    product=(left["score"]-right["score"])*delta;pairs.append(1.0 if product>0 else (.5 if product==0 else 0.0))
        def dcg(values):return sum((2**float(item["grade"])-1)/math.log2(i+2) for i,item in enumerate(values))
        ordered=sorted(group,key=lambda item:item["score"],reverse=True);ideal=sorted(group,key=lambda item:float(item["grade"]),reverse=True)
        denominator=dcg(ideal);ndcgs.append(dcg(ordered)/denominator if denominator else 0.0)
    grades=[float(item["grade"]) for item in items];margins=[item["margin"] for item in items]
    statistic=spearmanr(grades,margins).statistic
    return {"pairwise_accuracy":statistics.mean(pairs),"ndcg":statistics.mean(ndcgs),
            "spearman_oof_margin":None if not np.isfinite(statistic) else float(statistic)}

def fold_map(rows,folds=8):
    ids=sorted({row["ranking_group"] for row in rows},key=lambda value:hashlib.sha256(value.encode()).hexdigest())
    return {group:index%folds for index,group in enumerate(ids)}

def oof_for_config(rows,weights,folds):
    output=[]
    for fold in sorted(set(folds.values())):
        train=[row for row in rows if folds[row["ranking_group"]]!=fold];test=[row for row in rows if folds[row["ranking_group"]]==fold]
        threshold=best_threshold(train,weights)
        output.extend({"id":row["id"],"label":row["label"],"grade":row["grade"],"scenario":row["scenario"],
                       "ranking_group":row["ranking_group"],"score":score(row,weights),
                       "margin":score(row,weights)-threshold,"threshold":threshold,"fold":fold} for row in test)
    return output

def inner_score(rows,weights,folds,outer):
    output=[]
    for fold in sorted(set(folds.values())-{outer}):
        train=[row for row in rows if folds[row["ranking_group"]] not in {outer,fold}]
        test=[row for row in rows if folds[row["ranking_group"]]==fold];threshold=best_threshold(train,weights)
        output.extend({"label":row["label"],"margin":score(row,weights)-threshold} for row in test)
    return classification(output)["macro_f1"]

def nested_model(rows,folds):
    output=[];fold_details=[]
    for outer in sorted(set(folds.values())):
        train=[row for row in rows if folds[row["ranking_group"]]!=outer];test=[row for row in rows if folds[row["ranking_group"]]==outer]
        trials=[]
        for index,(name,weights) in enumerate(CONFIGS.items()):trials.append((inner_score(rows,weights,folds,outer),-index,name,weights))
        inner,_,name,weights=max(trials);threshold=best_threshold(train,weights);fold_items=[]
        for row in test:
            value=score(row,weights);item={"id":row["id"],"label":row["label"],"grade":row["grade"],"scenario":row["scenario"],
                "ranking_group":row["ranking_group"],"score":value,"margin":value-threshold,"fold":outer,"config":name}
            output.append(item);fold_items.append(item)
        fold_details.append({"fold":outer,"config":name,"inner_macro_f1":inner,"threshold":threshold,
                             **classification(fold_items)})
    return output,fold_details

def subgroup(items):
    result={}
    for name in sorted({item["scenario"] for item in items}):
        subset=[item for item in items if item["scenario"]==name];metrics=classification(subset)
        result[name]={"cases":len(subset),"macro_f1":metrics["macro_f1"],"fp":metrics["fp"],"fn":metrics["fn"]}
    return result

def distribution(rows,key):
    result={}
    for label in (0,1):
        values=np.asarray([float(row[key]) for row in rows if int(row["label"]>=1)==label])
        result[str(label)]={"mean":float(values.mean()),"std":float(values.std()),"p10":float(np.percentile(values,10)),
                            "p50":float(np.percentile(values,50)),"p90":float(np.percentile(values,90))}
    return result

def bootstrap_delta(left,right,resamples=2000):
    left_by={item["id"]:item for item in left};right_by={item["id"]:item for item in right};groups=defaultdict(list)
    for item in left:groups[item["ranking_group"]].append(item["id"])
    ids=sorted(groups);rng=random.Random(42);deltas=[]
    for _ in range(resamples):
        selected=[case for group in (rng.choice(ids) for _ in ids) for case in groups[group]]
        lp=[left_by[case] for case in selected];rp=[right_by[case] for case in selected]
        deltas.append(classification(lp)["macro_f1"]-classification(rp)["macro_f1"])
    return {"estimate":classification(left)["macro_f1"]-classification(right)["macro_f1"],
            "ci95":[float(np.percentile(deltas,2.5)),float(np.percentile(deltas,97.5))],"resamples":resamples,"seed":42}

def fixed_items(rows,weights,threshold):
    return [{"id":row["id"],"label":row["label"],"grade":row["grade"],"scenario":row["scenario"],"ranking_group":row["ranking_group"],
             "score":score(row,weights),"margin":score(row,weights)-threshold} for row in rows]

def main():
    p=argparse.ArgumentParser();p.add_argument("--run",required=True);p.add_argument("--output",required=True);p.add_argument("--bootstrap",type=int,default=2000)
    args=p.parse_args();started=time.perf_counter();root=Path(args.run)/"development"
    models={name:json.loads((root/f"{name}-dev.json").read_text())["predictions"] for name in ("T0","T1","T2","T3")}
    ids=[row["id"] for row in models["T0"]]
    if any([row["id"] for row in models[name]]!=ids for name in models):raise SystemExit("Prediction order mismatch")
    folds=fold_map(models["T0"]);audit={"groups":len(folds),"folds":8,"group_counts":dict(Counter(folds.values())),"case_counts":{}}
    for name,rows in models.items():audit["case_counts"][name]=len(rows)
    results={};nested_items={}
    for model,rows in models.items():
        nested,details=nested_model(rows,folds);nested_items[model]=nested
        config_cv={name:classification(oof_for_config(rows,weights,folds))["macro_f1"] for name,weights in CONFIGS.items()}
        selected=max(CONFIGS,key=lambda name:(config_cv[name],-list(CONFIGS).index(name)));weights=CONFIGS[selected]
        threshold=best_threshold(rows,weights);fixed=fixed_items(rows,weights,threshold)
        ablations={name:classification(oof_for_config(rows,weights,folds))["macro_f1"] for name,weights in ABLATIONS.items()}
        fold_f1=[item["macro_f1"] for item in details]
        results[model]={"selected_config":selected,"weights":{"neural":weights[0],"requirement":weights[1],"rule":weights[2]},
            "config_grouped_oof":config_cv,"nested_grouped":{"classification":classification(nested),"ranking":ranking(nested),
                "fold_macro_f1_mean":statistics.mean(fold_f1),"fold_macro_f1_std":statistics.pstdev(fold_f1),"folds":details,
                "subgroups":subgroup(nested)},
            "full_development_refit":{"threshold":threshold,"classification":classification(fixed)},"ablations_grouped_oof":ablations,
            "distributions":{key:distribution(rows,key) for key in ("neural","requirement","rule","constraint","hybrid")}}
    model_selection=[];selected_output=[]
    for outer in range(8):
        trials=[]
        for mi,model in enumerate(("T0","T1","T2","T3")):
            for ci,(config,weights) in enumerate(CONFIGS.items()):trials.append((inner_score(models[model],weights,folds,outer),-mi,-ci,model,config,weights))
        inner,_,_,model,config,weights=max(trials);train=[r for r in models[model] if folds[r["ranking_group"]]!=outer];threshold=best_threshold(train,weights)
        test=[r for r in models[model] if folds[r["ranking_group"]]==outer];items=[]
        for row in test:
            value=score(row,weights);item={"id":row["id"],"label":row["label"],"grade":row["grade"],"scenario":row["scenario"],
                "ranking_group":row["ranking_group"],"score":value,"margin":value-threshold,"fold":outer,"model":model,"config":config}
            items.append(item);selected_output.append(item)
        model_selection.append({"fold":outer,"model":model,"config":config,"inner_macro_f1":inner,"threshold":threshold,**classification(items)})
    frozen=.4216027202606201;baseline_weights=CONFIGS["R60_RULE40"]
    fixed={name:fixed_items(rows,baseline_weights,frozen) for name,rows in models.items()}
    comparisons={}
    for name in ("T1","T2","T3"):
        comparisons[name]={"nested_vs_t0":bootstrap_delta(nested_items[name],nested_items["T0"],args.bootstrap),
                           "frozen_scoring_vs_t0":bootstrap_delta(fixed[name],fixed["T0"],args.bootstrap)}
    output={"scope":"development-only; no locked evaluation accessed","cases":len(ids),"fold_audit":audit,
        "scoring_configs":{name:{"neural":v[0],"requirement":v[1],"rule":v[2],"hard_constraint_cap":.35} for name,v in CONFIGS.items()},
        "models":results,"nested_model_selection":{"classification":classification(selected_output),"ranking":ranking(selected_output),
            "selection_frequency":dict(Counter(item["model"] for item in model_selection)),"folds":model_selection},
        "paired_group_bootstrap":comparisons,
        "resource":{"seconds":time.perf_counter()-started,"peak_rss_mb":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024}}
    Path(args.output).write_text(json.dumps(output,indent=2),encoding="utf-8")
    print(json.dumps({"models":{name:{"config":value["selected_config"],"nested":value["nested_grouped"]["classification"],
        "fold_std":value["nested_grouped"]["fold_macro_f1_std"]} for name,value in results.items()},
        "nested_selection":output["nested_model_selection"]["classification"],"bootstrap":comparisons,"resource":output["resource"]},indent=2))
if __name__=="__main__":main()
