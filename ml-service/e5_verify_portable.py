"""Verify the portable archive contents without importing ML dependencies."""
import argparse,hashlib,json,re
from pathlib import Path

FORBIDDEN=re.compile(r"(^|/)(locked[-_]v\d+|\.env|\.git|credentials?|secrets?)(/|\.|$)",re.I)
def digest(path):
    value=hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda:handle.read(1048576),b""):value.update(block)
    return value.hexdigest()
def main():
    p=argparse.ArgumentParser();p.add_argument("--package",default=".");args=p.parse_args();root=Path(args.package).resolve()
    manifest=json.loads((root/"PACKAGE_MANIFEST.json").read_text(encoding="utf-8"));failures=[]
    for relative,metadata in manifest["files"].items():
        path=root/relative
        if FORBIDDEN.search(relative) or not path.is_file() or path.stat().st_size!=metadata["bytes"] or digest(path)!=metadata["sha256"]:failures.append(relative)
    unexpected=[str(path.relative_to(root)) for path in root.rglob("*") if path.is_file() and path.name!="PACKAGE_MANIFEST.json" and str(path.relative_to(root)) not in manifest["files"]]
    if failures or unexpected:raise SystemExit(json.dumps({"checksum_failures":failures,"unexpected_files":unexpected},indent=2))
    if manifest.get("locked_datasets_included") is not False:raise SystemExit("Portable manifest does not explicitly exclude locked datasets")
    print(json.dumps({"status":"PASS","files":len(manifest["files"]),"package_id":manifest["package_id"]},indent=2))
if __name__=="__main__":main()
