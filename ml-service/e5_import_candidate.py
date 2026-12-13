"""Verify a downloaded export and import it without touching the runtime model."""
import argparse,hashlib,json,shutil
from pathlib import Path
import numpy as np
import torch
import torch.nn.functional as F
from transformers import AutoModel,AutoTokenizer

def digest(path):
    value=hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda:handle.read(1048576),b""):value.update(block)
    return value.hexdigest()
def main():
    p=argparse.ArgumentParser();p.add_argument("--export",required=True);p.add_argument("--destination-root",required=True)
    args=p.parse_args();source=Path(args.export).resolve();manifest=json.loads((source/"EXPORT_MANIFEST.json").read_text())
    if manifest.get("format")!="e5-domain-export-v1" or manifest.get("architecture")!="multilingual_e5_small" or manifest.get("embedding_dimensions")!=384:
        raise SystemExit("Incompatible E5 export manifest")
    failures=[]
    for relative,metadata in manifest["files"].items():
        path=source/relative
        if not path.is_file() or path.stat().st_size!=metadata["bytes"] or digest(path)!=metadata["sha256"]:failures.append(relative)
    if failures:raise SystemExit("Incomplete or corrupt export: "+json.dumps(failures))
    model_dir=source/"model";tokenizer=AutoTokenizer.from_pretrained(model_dir,local_files_only=True,trust_remote_code=False)
    model=AutoModel.from_pretrained(model_dir,local_files_only=True,trust_remote_code=False,use_safetensors=True).cpu().eval()
    if model.config.hidden_size!=384:raise SystemExit("Model does not produce 384-dimensional embeddings")
    encoded=tokenizer([manifest["reference"]["text"]],return_tensors="pt")
    with torch.inference_mode():
        hidden=model(**encoded).last_hidden_state;mask=encoded["attention_mask"].unsqueeze(-1).to(hidden.dtype)
        actual=F.normalize((hidden*mask).sum(1)/mask.sum(1).clamp(min=1e-9),p=2,dim=1)[0].numpy()
    expected=np.asarray(manifest["reference"]["vector"],dtype=np.float32);cosine=float(np.dot(actual,expected));drift=float(np.max(np.abs(actual-expected)))
    if cosine<.999999 or drift>1e-5:raise SystemExit(f"Offline numerical verification failed: cosine={cosine}, drift={drift}")
    destination=Path(args.destination_root).resolve()/("candidate-"+manifest["model_sha256"][:12])
    if destination.exists():raise SystemExit(f"Refusing to overwrite existing artifact: {destination}")
    destination.parent.mkdir(parents=True,exist_ok=True);shutil.copytree(source,destination)
    print(json.dumps({"status":"PASS","imported":str(destination),"cosine":cosine,"max_abs_drift":drift,
                      "runtime_unchanged":True},indent=2))
if __name__=="__main__":main()
