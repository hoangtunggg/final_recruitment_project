"""Build the minimal Kaggle/Colab archive; locked datasets are never copied."""
import argparse,hashlib,json,shutil,tarfile
from pathlib import Path

SCRIPTS=("e5_train.py","e5_evaluate.py","e5_model.py","e5_requirements.py","e5_constraints.py","server.py",
         "e5_compare_domain_trials.py","e5_verify_gpu_package.py","e5_verify_portable.py","e5_gpu_probe.py",
         "e5_bootstrap_portable.py","e5_export_results.py","e5_import_candidate.py","run_e5_lora_gpu.sh")
SCRIPTS += ("e5_grouped_calibrate.py",)
SCRIPTS += ("e5_compare_improvements.py",)
DATA=("document-train.jsonl","document-dev.jsonl","requirement-train.jsonl","requirement-dev.jsonl",
      "multitask-train.jsonl","multitask-dev.jsonl","dataset-manifest.json")
def digest(path):
    value=hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda:handle.read(1048576),b""):value.update(block)
    return value.hexdigest()
def main():
    p=argparse.ArgumentParser();p.add_argument("--output",required=True);p.add_argument("--workspace")
    args=p.parse_args();root=Path(__file__).resolve().parent;domain=root/"artifacts-e5/domain-v3"
    output=Path(args.output).resolve();workspace=Path(args.workspace).resolve() if args.workspace else output.parent/"e5-domain-gpu-portable"
    if workspace.exists():raise SystemExit(f"Refusing to overwrite existing workspace: {workspace}")
    if output.exists() or output.with_suffix(output.suffix+".sha256").exists():raise SystemExit(f"Refusing to overwrite existing archive: {output}")
    (workspace/"data").mkdir(parents=True);(workspace/"config").mkdir();(workspace/"notebooks").mkdir()
    for name in SCRIPTS:shutil.copy2(root/name,workspace/name)
    for name in DATA:
        if "locked" in name.casefold():raise RuntimeError("Locked dataset copy refused")
        shutil.copy2(domain/name,workspace/"data"/name)
    shutil.copy2(root/"artifacts-e5/data/dev.jsonl",workspace/"data/evaluation-dev.jsonl")
    shutil.copy2(root/"artifacts-e5/requirement-v1/calibration.json",workspace/"config/calibration-v1.json")
    for name in ("requirements-e5-portable.txt","E5_PORTABLE_PROVENANCE.md"):
        shutil.copy2(root/name,workspace/name)
    repository=root.parent
    for name in ("e5_domain_training_kaggle_one_cell.ipynb",):
        shutil.copy2(repository/"notebooks"/name,workspace/"notebooks"/name)
    package_source=json.loads((domain/"gpu-package-manifest.json").read_text())
    model_manifest={key:package_source[key] for key in ("architecture","model_revision","model_sha256","tokenizer_sha256")}
    model_manifest.update({"embedding_dimensions":384,"model_included":False,"base_model_must_be_supplied_separately":True})
    (workspace/"config/model-manifest.json").write_text(json.dumps(model_manifest,indent=2),encoding="utf-8")
    training={"trials":{"T0":"pretrained","T1":"document LoRA","T2":"requirement LoRA","T3":"balanced multitask LoRA"},
              "lora":{"rank":8,"alpha":16,"dropout":.05,"targets":["query","value"]},
              "optimization":{"learning_rate":1e-4,"max_length":192,"max_examples_per_epoch":128,"epochs":5,
                              "gradient_accumulation":2,"patience":5,"gradient_clip":1.0,"seed":42,
                              "sampling":"one-task-diverse-example-per-source-group",
                              "truncation":"balanced-head-tail-v1","checkpoint_version":2,
                              "conditional_resume_to_epochs":10,"epochs_override":"E5_EPOCHS"},
              "selection":"development only; e5_compare_domain_trials.py","locked_datasets_allowed":False}
    (workspace/"config/training.json").write_text(json.dumps(training,indent=2),encoding="utf-8")
    readme="""# Portable E5 domain training\n\nNo locked data or base model is included. Supply the reviewed base model separately, then run:\n\n```bash\npython e5_verify_portable.py --package .\npython e5_bootstrap_portable.py --install\nE5_PACKAGE_DIR=$PWD/data E5_MODEL_DIR=/path/to/reviewed-model \\\nE5_DEV_EVALUATION=$PWD/data/evaluation-dev.jsonl \\\nE5_CALIBRATION=$PWD/config/calibration-v1.json \\\nE5_OUTPUT_DIR=$PWD/results bash run_e5_lora_gpu.sh\npython e5_export_results.py --runs results --base-model /path/to/reviewed-model --output export\n```\n"""
    (workspace/"README.md").write_text(readme,encoding="utf-8")
    files={}
    for path in sorted(workspace.rglob("*")):
        if path.is_file():files[str(path.relative_to(workspace))]={"sha256":digest(path),"bytes":path.stat().st_size}
    manifest={"package_id":"e5-domain-t0-t3-v2","architecture":"multilingual_e5_small",
              "locked_datasets_included":False,"private_data_included":False,"base_model_included":False,
              "files":files}
    (workspace/"PACKAGE_MANIFEST.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
    output.parent.mkdir(parents=True,exist_ok=True)
    with tarfile.open(output,"w:gz") as archive:
        archive.add(workspace,arcname="e5-domain-gpu-portable",recursive=True)
    checksum=digest(output);output.with_suffix(output.suffix+".sha256").write_text(f"{checksum}  {output.name}\n",encoding="utf-8")
    print(json.dumps({"archive":str(output),"bytes":output.stat().st_size,"sha256":checksum,
                      "workspace":str(workspace),"files":len(files)},indent=2))
if __name__=="__main__":main()
