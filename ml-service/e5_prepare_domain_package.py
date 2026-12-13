"""Build audited document/requirement triplets and freeze unused locked-v8."""
from __future__ import annotations

import argparse, hashlib, json, re
from collections import Counter, defaultdict
from pathlib import Path

from server import skill_evidence


def load(path): return [json.loads(line) for line in Path(path).open(encoding="utf-8")]
def normalized_hash(text):
    return hashlib.sha256(re.sub(r"\s+", " ", text.casefold()).strip().encode()).hexdigest()
def dump(path, rows):
    payload="".join(json.dumps(row,ensure_ascii=False)+"\n" for row in rows)
    Path(path).write_text(payload,encoding="utf-8"); return hashlib.sha256(payload.encode()).hexdigest()
def required(text):
    match=re.search(r"(?im)^\s*(?:required|bắt buộc|yêu cầu)\s*:\s*(.+)$",text)
    return [x.strip() for x in re.split(r"\s*[,;]\s*",match.group(1)) if x.strip()] if match else []
def groups(rows):
    result=defaultdict(list)
    for row in rows: result[row["jd_group"]].append(row)
    return result
def document_triplets(rows):
    output=[]
    for group_id, values in sorted(groups(rows).items()):
        positives=[row for row in values if row.get("label_kind") in {"published_positive","alias_practical_positive",
                  "bilingual_project_positive","same_role_partial_positive","long_relevant_positive"}]
        selector=int(hashlib.sha256(group_id.encode()).hexdigest(),16)
        positive=positives[selector%len(positives)] if positives else max(values,key=lambda row:float(row.get("grade",row["label"])))
        negatives=[row for row in values if float(row.get("grade",row["label"]))<.5]
        if not negatives: continue
        negative=negatives[(selector//len(positives or [1]))%len(negatives)]
        output.append({"id":group_id+":document","source_group":group_id,"task":"document",
          "anchor":positive["jd"],"positive":positive["cv"],"negative":negative["cv"],
          "positive_grade":positive.get("grade",positive["label"]),
          "negative_grade":negative.get("grade",negative["label"]),
          "positive_status":positive.get("label_kind"),"negative_status":negative.get("label_kind"),
          "anchor_prefix":"passage: ","evidence_prefix":"query: "})
    return output
def requirement_triplets(rows):
    output=[];seen=set()
    for group_id, values in sorted(groups(rows).items()):
        for requirement in required(values[0]["jd"]):
            evidence=[(row,skill_evidence(row["cv"],requirement)) for row in values]
            positives=[pair for pair in evidence if pair[1]["status"]=="matched" and pair[1].get("evidence")]
            negatives=[pair for pair in evidence if pair[1]["status"] in {"contradicted","partial","unverified"} and pair[1].get("evidence")]
            if not positives or not negatives: continue
            status_order=sorted({pair[1]["status"] for pair in negatives})
            chosen_status=status_order[int(hashlib.sha256((group_id+requirement).encode()).hexdigest(),16)%len(status_order)]
            negative=max((pair for pair in negatives if pair[1]["status"]==chosen_status),key=lambda pair:float(pair[0].get("grade",0)))
            item={"id":f"{group_id}:requirement:{requirement}","source_group":group_id,"task":"requirement",
              "anchor":requirement,"positive":positives[0][1]["evidence"],"negative":negative[1]["evidence"],
              "negative_status":negative[1]["status"],"anchor_prefix":"query: ","evidence_prefix":"passage: "}
            digest=hashlib.sha256((item["anchor"]+"\0"+item["positive"]+"\0"+item["negative"]).encode()).hexdigest()
            if digest not in seen: seen.add(digest);output.append(item)
    return output
def audit(name, rows):
    hashes=[hashlib.sha256((r["anchor"]+"\0"+r["positive"]+"\0"+r["negative"]).encode()).hexdigest() for r in rows]
    templates=[re.sub(r"\d+","#",re.sub(r"\s+"," ",r["anchor"].casefold())) for r in rows]
    return {"name":name,"examples":len(rows),"groups":len({r["source_group"] for r in rows}),
      "exact_duplicates":len(hashes)-len(set(hashes)),"repeated_anchor_templates":len(templates)-len(set(templates)),
      "negative_statuses":dict(Counter(r.get("negative_status","graded_document") for r in rows))}
def main():
    p=argparse.ArgumentParser();p.add_argument("--train",required=True);p.add_argument("--dev",required=True)
    p.add_argument("--source",required=True);p.add_argument("--used-locked",action="append",default=[])
    p.add_argument("--output-dir",required=True);p.add_argument("--locked-groups",type=int,default=40);args=p.parse_args()
    destination=Path(args.output_dir);destination.mkdir(parents=True,exist_ok=True)
    train=load(args.train);dev=load(args.dev)
    doc_train=document_triplets(train);doc_dev=document_triplets(dev)
    req_train=requirement_triplets(train);req_dev=requirement_triplets(dev)
    train_evidence={normalized_hash(row[field]) for row in req_train for field in ("positive","negative")}
    req_dev=[row for row in req_dev if not any(normalized_hash(row[field]) in train_evidence
                                                for field in ("positive","negative"))]
    def balanced(left,right):
        size=min(len(left),len(right))
        return [item for index in range(size) for item in (left[index],right[index])] if left and right else []
    multi_train=balanced(doc_train,req_train);multi_dev=balanced(doc_dev,req_dev)
    files={}
    for name,values in (("document-train.jsonl",doc_train),("document-dev.jsonl",doc_dev),
                        ("requirement-train.jsonl",req_train),("requirement-dev.jsonl",req_dev)):
        files[name]={"sha256":dump(destination/name,values),**audit(name,values)}
    for name,values in (("multitask-train.jsonl",multi_train),("multitask-dev.jsonl",multi_dev)):
        files[name]={"sha256":dump(destination/name,values),**audit(name,values),
                     "schedule":"alternating document/requirement; --max-groups sets comparable total budget"}
    train_groups={row["jd_group"] for row in train};dev_groups={row["jd_group"] for row in dev}
    source_text_overlap={field:len({normalized_hash(row[field]) for row in train}&
                                   {normalized_hash(row[field]) for row in dev}) for field in ("cv","jd")}
    task_text_overlap={task:{field:len({normalized_hash(row[field]) for row in left}&
                                         {normalized_hash(row[field]) for row in right})
                              for field in ("anchor","positive","negative")}
                       for task,left,right in (("document",doc_train,doc_dev),("requirement",req_train,req_dev))}
    used=train_groups|dev_groups
    for path in args.used_locked: used|={row["jd_group"] for row in load(path)}
    source=load(args.source);source_groups=groups(source)
    available=sorted(set(source_groups)-used,key=lambda value:hashlib.sha256(value.encode()).hexdigest())[:args.locked_groups]
    locked=[row for group_id in available for row in source_groups[group_id]]
    locked_hash=dump(destination/"locked-v8.jsonl",locked)
    manifest={"architecture":"multilingual_e5_small","base_revision":"614241f622f53c4eeff9890bdc4f31cfecc418b3",
      "source_sha256":hashlib.sha256(Path(args.source).read_bytes()).hexdigest(),"files":files,
      "splits":{"train_groups":len(train_groups),"dev_groups":len(dev_groups),"train_dev_overlap":len(train_groups&dev_groups),
                "source_exact_text_overlap":source_text_overlap,"task_exact_text_overlap":task_text_overlap},
      "locked_v8":{"groups":len(available),"cases":len(locked),"sha256":locked_hash,"opened":False,"evaluations":0,
                   "group_overlap_with_train_dev_prior_locked":len(set(available)&used)},
      "labels":{"human_reviewed":False,"kind":"synthetic/rule-authored engineering evidence"},
      "limitations":["No representative human-reviewed recruitment labels.","Template repetition remains in the synthetic source.",
                     "Missing evidence is never converted to a confirmed negative."]}
    (destination/"dataset-manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
    print(json.dumps(manifest,indent=2))
if __name__=="__main__":main()
