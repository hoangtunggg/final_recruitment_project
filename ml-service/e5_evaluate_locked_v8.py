"""One-attempt local-only Locked V8 evaluation after the release candidate is frozen."""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path


LOCKED_SHA256 = "622b716663c70831435fb4a007d36e19042e06cdc5a927882295354e6b937dd2"


def digest(path: str | Path) -> str:
    value = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(1048576), b""):
            value.update(block)
    return value.hexdigest()


def atomic_json(path: Path, value: dict) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2), encoding="utf-8")
    temporary.replace(path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate-manifest", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--locked", required=True)
    parser.add_argument("--state", required=True)
    parser.add_argument("--calibration", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--confirm-final", action="store_true")
    args = parser.parse_args()
    if not args.confirm_final:
        raise SystemExit("Explicit --confirm-final is required")

    root = Path(__file__).resolve().parent.parent
    locked = Path(args.locked).resolve()
    state_path = Path(args.state).resolve()
    output = Path(args.output).resolve()
    model = Path(args.model).resolve()
    calibration = Path(args.calibration).resolve()
    manifest_path = Path(args.candidate_manifest).resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    if manifest.get("schema_version") != "cvjd-release-candidate-v1":
        raise SystemExit("Unsupported release-candidate manifest")
    if manifest.get("status") != "FROZEN_AWAITING_LOCKED_V8":
        raise SystemExit("Release candidate is not frozen for final evaluation")
    if locked.name not in {"locked-v8.jsonl", "locked_v8.jsonl"} or digest(locked) != LOCKED_SHA256:
        raise SystemExit("Locked V8 identity/checksum mismatch")
    if digest(model / "model.safetensors") != manifest["model"]["model_sha256"]:
        raise SystemExit("Frozen model checksum mismatch")
    if digest(model / "tokenizer.json") != manifest["model"]["tokenizer_sha256"]:
        raise SystemExit("Frozen tokenizer checksum mismatch")
    if digest(calibration) != manifest["scoring"]["calibration_sha256"]:
        raise SystemExit("Frozen calibration checksum mismatch")
    for relative, expected in manifest["implementation_sha256"].items():
        path = root / relative
        if not path.is_file() or digest(path) != expected:
            raise SystemExit(f"Frozen implementation checksum mismatch: {relative}")

    state = json.loads(state_path.read_text(encoding="utf-8"))
    if state.get("locked_sha256") != LOCKED_SHA256 or state.get("evaluations") != 0 or state.get("status") != "FROZEN_UNOPENED":
        raise SystemExit("Locked V8 is not eligible for its one final attempt")
    if output.exists():
        raise SystemExit(f"Refusing to overwrite final evaluation: {output}")

    state.update({
        "status": "IN_PROGRESS_ONE_ATTEMPT_CONSUMED",
        "candidate_manifest_sha256": digest(manifest_path),
        "candidate_model_sha256": manifest["model"]["model_sha256"],
        "candidate_calibration_sha256": manifest["scoring"]["calibration_sha256"],
    })
    atomic_json(state_path, state)
    output.mkdir(parents=True)
    result = output / "candidate.json"
    subprocess.run([
        sys.executable, str(Path(__file__).with_name("e5_evaluate.py")),
        "--dataset", str(locked), "--model", str(model),
        "--calibration", str(calibration), "--output", str(result),
        "--allow-locked-test",
    ], check=True)
    checksums = {
        "candidate.json": {"sha256": digest(result), "bytes": result.stat().st_size},
        "candidate_manifest_sha256": digest(manifest_path),
    }
    atomic_json(output / "RESULT_CHECKSUMS.json", checksums)
    state.update({"status": "COMPLETE", "evaluations": 1, "results": checksums})
    atomic_json(state_path, state)
    print(json.dumps(state, indent=2))


if __name__ == "__main__":
    main()
