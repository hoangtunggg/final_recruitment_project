"""Preserve platform PyTorch while resolving the verified Kaggle dependencies."""
import argparse,json,subprocess,sys
from importlib import metadata
from pathlib import Path

def installed(name):
    try:return metadata.version(name)
    except metadata.PackageNotFoundError:return None

def requirements(path):
    result={}
    for line in Path(path).read_text().splitlines():
        line=line.strip()
        if line and not line.startswith("#"):
            name,version=line.split("==",1);result[name.casefold()]=version
    return result

def native_bf16(torch):
    if not torch.cuda.is_available():return False
    major,_=torch.cuda.get_device_capability(0)
    return major>=8 and torch.cuda.is_bf16_supported()

def main():
    p=argparse.ArgumentParser();p.add_argument("--requirements",default="requirements-e5-portable.txt")
    p.add_argument("--install",action="store_true");p.add_argument("--output");args=p.parse_args()
    try:
        import torch
    except ImportError as exc:raise SystemExit("Platform PyTorch is missing; install a CUDA build appropriate for this host first") from exc
    before={"torch":torch.__version__,"cuda_build":torch.version.cuda}
    status={**before,"cuda_available":torch.cuda.is_available(),
            "device":torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
            "native_bf16":native_bf16(torch),
            "compute_capability":list(torch.cuda.get_device_capability(0)) if torch.cuda.is_available() else None,
            "torchao":installed("torchao"),"requirements":requirements(args.requirements)}
    if not torch.cuda.is_available():raise SystemExit("Installed PyTorch cannot access a CUDA GPU")
    if args.install:
        if installed("torchao") is not None:
            subprocess.run([sys.executable,"-m","pip","uninstall","-y","torchao"],check=True)
        subprocess.run([sys.executable,"-m","pip","install","--no-cache-dir","--upgrade-strategy","only-if-needed",
                        "-r",str(Path(args.requirements))],check=True)
        import torch as verified_torch
        after={"torch":verified_torch.__version__,"cuda_build":verified_torch.version.cuda}
        if after!=before:raise SystemExit(f"Platform PyTorch/CUDA changed unexpectedly: {before} -> {after}")
        mismatches={name:{"expected":expected,"installed":installed(name)}
                    for name,expected in status["requirements"].items() if installed(name)!=expected}
        if mismatches:raise SystemExit("Dependency verification failed: "+json.dumps(mismatches))
        if installed("torchao") is not None:raise SystemExit("Incompatible torchao remains installed")
        status.update({"installed":{name:installed(name) for name in status["requirements"]},
                       "torchao_after":installed("torchao"),"platform_preserved":True})
    if args.output:Path(args.output).write_text(json.dumps(status,indent=2))
    print(json.dumps(status,indent=2))
if __name__=="__main__":main()
