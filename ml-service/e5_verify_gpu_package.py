"""Fail-fast verification for the offline CUDA training package."""
import argparse, json, shutil
from pathlib import Path
import torch
from e5_model import MODEL_REVISION, MODEL_SHA256, TOKENIZER_SHA256, sha256

def main():
    p=argparse.ArgumentParser();p.add_argument("--model",required=True);p.add_argument("--manifest",required=True)
    p.add_argument("--output",required=True);args=p.parse_args();model=Path(args.model);manifest=json.loads(Path(args.manifest).read_text())
    checks={"revision":manifest["base_revision"]==MODEL_REVISION,
      "model_sha256":sha256(model/"model.safetensors")==MODEL_SHA256,
      "tokenizer_sha256":sha256(model/"tokenizer.json")==TOKENIZER_SHA256,
      "split_overlap_zero":manifest["splits"]["train_dev_overlap"]==0,
      "locked_overlap_zero":manifest["locked_v8"]["group_overlap_with_train_dev_prior_locked"]==0}
    root=Path(args.manifest).parent
    for name,metadata in manifest["files"].items(): checks["sha256:"+name]=sha256(root/name)==metadata["sha256"]
    if not all(checks.values()): raise SystemExit("Package verification failed: "+json.dumps(checks))
    if not torch.cuda.is_available(): raise SystemExit("Package hashes PASS; CUDA GPU unavailable; do not start training")
    checks["cuda_build"]=torch.version.cuda is not None
    if not checks["cuda_build"]: raise SystemExit("CUDA device detected but PyTorch has no CUDA build")
    properties=torch.cuda.get_device_properties(0)
    output={"status":"PASS","checks":checks,"torch":torch.__version__,"cuda":torch.version.cuda,
      "device":properties.name,"gpu_memory_mb":properties.total_memory/1048576,
      "disk_free_gb":shutil.disk_usage(root).free/1073741824}
    Path(args.output).write_text(json.dumps(output,indent=2),encoding="utf-8");print(json.dumps(output,indent=2))
if __name__=="__main__":main()
