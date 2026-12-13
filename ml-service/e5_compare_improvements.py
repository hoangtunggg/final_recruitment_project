"""Compare scoring-only, fine-tuning-only and combined development results."""
import argparse,json
from pathlib import Path

def main():
    p=argparse.ArgumentParser();p.add_argument("--runs",required=True);p.add_argument("--output",required=True)
    args=p.parse_args();root=Path(args.runs)
    evaluations={name:json.loads((root/f"{name}-dev.json").read_text()) for name in ("T0","T1","T2","T3")}
    grouped={name:json.loads((root/f"{name}-grouped-calibration.json").read_text()) for name in ("T0","T1","T2","T3")}
    baseline=evaluations["T0"]
    output={"scope":"development-only; identical dataset, evaluator and frozen T0 threshold",
            "baseline":{"trial":"T0","hybrid_macro_f1":baseline["hybrid"]["macro_f1"],
                        "hybrid_spearman":baseline["hybrid"]["spearman"],
                        "pairwise_accuracy":baseline["ranking"]["hybrid"]["pairwise_accuracy"]},
            "scoring_only":{"trial":"T0+hard-constraint scoring",
                "macro_f1":grouped["T0"]["candidate"]["classification_fixed_t0_threshold"]["macro_f1"],
                "grouped_oof_macro_f1":grouped["T0"]["candidate"]["grouped_oof"]["macro_f1"],
                "spearman":grouped["T0"]["candidate"]["ranking"]["spearman"],
                "pairwise_accuracy":grouped["T0"]["candidate"]["ranking"]["pairwise_accuracy_tie_aware"]},
            "fine_tuning_only":{},"combined":{}}
    for name in ("T1","T2","T3"):
        evaluation=evaluations[name];audit=grouped[name]
        output["fine_tuning_only"][name]={"macro_f1":evaluation["hybrid"]["macro_f1"],
            "delta_macro_f1":evaluation["hybrid"]["macro_f1"]-baseline["hybrid"]["macro_f1"],
            "neural_spearman":evaluation["neural"]["spearman"],
            "hybrid_pairwise_accuracy":evaluation["ranking"]["hybrid"]["pairwise_accuracy"]}
        combined=audit["candidate"]
        output["combined"][name]={"macro_f1":combined["classification_fixed_t0_threshold"]["macro_f1"],
            "delta_macro_f1":combined["classification_fixed_t0_threshold"]["macro_f1"]-baseline["hybrid"]["macro_f1"],
            "grouped_oof_macro_f1":combined["grouped_oof"]["macro_f1"],
            "spearman":combined["ranking"]["spearman"],
            "pairwise_accuracy":combined["ranking"]["pairwise_accuracy_tie_aware"]}
    Path(args.output).write_text(json.dumps(output,indent=2),encoding="utf-8");print(json.dumps(output,indent=2))
if __name__=="__main__":main()
