"""Atomically export all development evidence and resumable T1-T3 checkpoints."""
import argparse,hashlib,json,platform,shutil
from importlib import metadata
from pathlib import Path
import torch
import torch.nn.functional as F
from transformers import AutoModel,AutoTokenizer

def digest(path):
    value=hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda:handle.read(1048576),b""):value.update(block)
    return value.hexdigest()

def reference_vector(model_dir,text="query: portable E5 numerical verification"):
    tokenizer=AutoTokenizer.from_pretrained(model_dir,local_files_only=True,trust_remote_code=False)
    model=AutoModel.from_pretrained(model_dir,local_files_only=True,trust_remote_code=False,use_safetensors=True).cpu().eval()
    encoded=tokenizer([text],return_tensors="pt")
    with torch.inference_mode():
        hidden=model(**encoded).last_hidden_state;mask=encoded["attention_mask"].unsqueeze(-1).to(hidden.dtype)
        vector=F.normalize((hidden*mask).sum(1)/mask.sum(1).clamp(min=1e-9),p=2,dim=1)[0]
    return text,[float(value) for value in vector]

def verify_export(output):
    checksum=output/"EXPORT_CHECKSUMS.json"
    if not checksum.is_file():return False
    declared=json.loads(checksum.read_text())
    return all((output/name).is_file() and digest(output/name)==expected for name,expected in declared.items())

def version(name):
    try:return metadata.version(name)
    except metadata.PackageNotFoundError:return None

def main():
    p=argparse.ArgumentParser();p.add_argument("--runs",required=True);p.add_argument("--base-model",required=True)
    p.add_argument("--output",required=True);p.add_argument("--calibration");p.add_argument("--package-manifest")
    args=p.parse_args();runs=Path(args.runs);output=Path(args.output);temporary=output.with_name(output.name+".tmp")
    if output.exists():
        if verify_export(output):
            print(json.dumps({"output":str(output.resolve()),"status":"already-complete"},indent=2));return
        raise SystemExit(f"Existing export is incomplete or corrupt: {output}")
    if temporary.exists():shutil.rmtree(temporary)
    selection=json.loads((runs/"selection.json").read_text());selected=selection["selected"]
    source=Path(args.base_model) if selected=="T0" else runs/selected
    if not (source/"model.safetensors").is_file():raise SystemExit("Selected checkpoint is incomplete")
    (temporary/"model").mkdir(parents=True);(temporary/"development").mkdir();(temporary/"checkpoints").mkdir()
    for path in source.iterdir():
        if path.is_file() and path.name!="training_state.pt":shutil.copy2(path,temporary/"model"/path.name)
    for trial in ("T1","T2","T3"):
        checkpoint=runs/trial;required=("model.safetensors","tokenizer.json","artifact_manifest.json","training_state.pt")
        if not all((checkpoint/name).is_file() for name in required):raise SystemExit(f"Incomplete checkpoint: {trial}")
        shutil.copytree(checkpoint,temporary/"checkpoints"/trial)
    for path in runs.iterdir():
        if path.is_file() and path.suffix in {".json",".jsonl",".log"}:shutil.copy2(path,temporary/"development"/path.name)
    if (runs/"stage-5").is_dir():shutil.copytree(runs/"stage-5",temporary/"development/stage-5")
    model_hash=digest(temporary/"model/model.safetensors");tokenizer_hash=digest(temporary/"model/tokenizer.json")
    artifact=temporary/"model/artifact_manifest.json"
    if not artifact.is_file():
        artifact.write_text(json.dumps({"architecture":"multilingual_e5_small","base_revision":"614241f622f53c4eeff9890bdc4f31cfecc418b3",
            "model_sha256":model_hash,"tokenizer_sha256":tokenizer_hash,"preprocessing_version":"e5-query-passage-nfc-v1"},indent=2))
    reference_text,vector=reference_vector(temporary/"model")
    calibration=Path(args.calibration) if args.calibration else None
    package_manifest=Path(args.package_manifest) if args.package_manifest else None
    provenance={"python":platform.python_version(),"torch":torch.__version__,"cuda_build":torch.version.cuda,
        "device":torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "dependencies":{name:version(name) for name in ("transformers","peft","accelerate","sentencepiece","numpy","torchao")},
        "base_model":{"path":str(Path(args.base_model).resolve()),"model_sha256":digest(Path(args.base_model)/"model.safetensors"),
                      "tokenizer_sha256":digest(Path(args.base_model)/"tokenizer.json")},
        "calibration_sha256":digest(calibration) if calibration and calibration.is_file() else None,
        "package_manifest_sha256":digest(package_manifest) if package_manifest and package_manifest.is_file() else None,
        "selection":selection,"scope":"development-only"}
    (temporary/"PROVENANCE.json").write_text(json.dumps(provenance,indent=2))
    manifest={"format":"e5-domain-export-v2","selected_trial":selected,"architecture":"multilingual_e5_small",
        "base_revision":"614241f622f53c4eeff9890bdc4f31cfecc418b3","embedding_dimensions":384,
        "model_sha256":model_hash,"tokenizer_sha256":tokenizer_hash,"preprocessing_version":"e5-query-passage-nfc-v1",
        "scoring_version":"requirement-evidence-v1+constraint-v3","checkpoints":["T1","T2","T3"],
        "reference":{"text":reference_text,"vector":vector}}
    (temporary/"EXPORT_MANIFEST.json").write_text(json.dumps(manifest,indent=2))
    checksums={str(path.relative_to(temporary)):digest(path) for path in sorted(temporary.rglob("*")) if path.is_file()}
    (temporary/"EXPORT_CHECKSUMS.json").write_text(json.dumps(checksums,indent=2))
    if not verify_export(temporary):raise SystemExit("Export self-verification failed")
    temporary.replace(output)
    print(json.dumps({"output":str(output.resolve()),"status":"complete","selected":selected,
                      "files":len(checksums),"model_sha256":model_hash},indent=2))
if __name__=="__main__":main()
