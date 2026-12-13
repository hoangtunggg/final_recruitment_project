"""Attach deterministic V2 constraints to cached predictions without re-encoding."""
import argparse
import json
from pathlib import Path

from e5_constraints import constraint_evidence


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluation", action="append", required=True)
    parser.add_argument("--dataset", action="append", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    if len(args.evaluation) != len(args.dataset):
        raise SystemExit("Each cached evaluation requires one source dataset")
    predictions = []
    sources = []
    for evaluation_path, dataset_path in zip(args.evaluation, args.dataset):
        cached = json.loads(Path(evaluation_path).read_text())
        rows = [json.loads(line) for line in Path(dataset_path).open(encoding="utf-8")]
        if len(rows) != len(cached["predictions"]):
            raise SystemExit(f"Prediction/source count mismatch: {evaluation_path}")
        for row, prediction in zip(rows, cached["predictions"]):
            constraints = constraint_evidence(row["cv"], row["jd"])
            prediction = dict(prediction)
            prediction["constraint"] = constraints["score"] if constraints["score"] is not None else .5
            prediction["mandatory_unmet"] = constraints["mandatoryUnmet"]
            prediction["hard_constraint"] = constraints["hardContradiction"]
            predictions.append(prediction)
        sources.append({"evaluation": evaluation_path, "dataset": dataset_path, "cases": len(rows)})
    output = {"dataset": "combined-development-v2", "cases": len(predictions),
              "sources": sources, "predictions": predictions,
              "note": "E5/rule predictions reused; only deterministic V2 constraint fields were added."}
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps({key: output[key] for key in ("dataset", "cases", "sources")}, indent=2))


if __name__ == "__main__":
    main()
