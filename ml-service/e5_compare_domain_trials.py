"""Validation-only T0-T3 checkpoint selection; never reads a locked test."""
import argparse,json,re
from pathlib import Path

def main():
    p=argparse.ArgumentParser();p.add_argument("--trial",action="append",required=True,help="NAME=evaluation.json")
    p.add_argument("--output",required=True);args=p.parse_args();trials={}
    for item in args.trial:
        name,path=item.split("=",1);data=json.loads(Path(path).read_text())
        if re.match(r"(?i)^locked[-_]",data["dataset"]): raise SystemExit("Locked results forbidden during selection")
        trials[name]={"path":path,"neural_macro_f1":data["neural"]["macro_f1"],"neural_spearman":data["neural"]["spearman"],
          "requirement_pairwise":data["ranking"]["requirement"]["pairwise_accuracy"],
          "hybrid_macro_f1":data["hybrid"]["macro_f1"],"hybrid_pairwise":data["ranking"]["hybrid"]["pairwise_accuracy"]}
    baseline=trials["T0"];eligible=[]
    for name,value in trials.items():
        if name=="T0":continue
        if (value["neural_macro_f1"]>=baseline["neural_macro_f1"]+.005 and
            value["neural_spearman"]>=baseline["neural_spearman"]-.005 and
            value["requirement_pairwise"]>=baseline["requirement_pairwise"] and
            value["hybrid_macro_f1"]>=baseline["hybrid_macro_f1"]): eligible.append(name)
    selected=max(eligible,key=lambda name:(trials[name]["hybrid_macro_f1"],trials[name]["hybrid_pairwise"])) if eligible else "T0"
    output={"selection_dataset":"development only","trials":trials,"eligible_finetuned":eligible,"selected":selected,
      "reason":"bounded dominance gates; retain pretrained when no candidate meaningfully improves"}
    Path(args.output).write_text(json.dumps(output,indent=2),encoding="utf-8");print(json.dumps(output,indent=2))
if __name__=="__main__":main()
