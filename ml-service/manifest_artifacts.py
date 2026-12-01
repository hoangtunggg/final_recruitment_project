"""Hash locally retained experiment artifacts without serializing executable objects."""
import argparse
import hashlib
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", required=True)
    parser.add_argument("--version", required=True)
    args = parser.parse_args()
    root = Path(args.directory)
    files = [path for path in root.rglob("*") if path.is_file() and path.name != "manifest.json"]
    manifest = {"version":args.version, "promoted":False,
        "files":{str(path.relative_to(root)):{"bytes":path.stat().st_size,
            "sha256":hashlib.sha256(path.read_bytes()).hexdigest()} for path in sorted(files)}}
    (root/"manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps({"version":args.version, "files":len(files), "promoted":False}))


if __name__ == "__main__":
    main()
