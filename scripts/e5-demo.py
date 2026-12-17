"""Install authenticated-by-digest inference files for the isolated demo only."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import tarfile
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'ml-service/artifacts-e5'
ASSETS = json.loads(Path(__file__).with_name('e5-assets.json').read_text())
URL = 'https://github.com/hoangtunggg/final_recruitment_project/releases/download/e5-inference-v1/'


def check(path, expected):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    if h.hexdigest() != expected:
        raise SystemExit(f'SHA-256 mismatch: {path}. Existing files will not be replaced.')


def install(name, offline):
    asset = ASSETS[name]
    missing = {}
    for rel, digest in asset['files'].items():
        dest = BASE / rel
        if Path(rel).is_absolute() or dest.resolve() != dest or not dest.is_relative_to(BASE):
            raise SystemExit(f'Unexpected path: {dest}')
        if dest.exists():
            check(dest, digest)
        else:
            missing[rel] = dest
    if not missing:
        return
    if offline:
        raise SystemExit(f'Missing {next(iter(missing))}. Run python3 scripts/e5-demo.py {name}')
    BASE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=BASE) as tmp:
        archive = Path(tmp) / asset['asset']
        print('Downloading', archive.name, flush=True)
        with urllib.request.urlopen(URL + archive.name, timeout=120) as src, archive.open('wb') as f:
            shutil.copyfileobj(src, f, 1024 * 1024)
        check(archive, asset['sha256'])
        with tarfile.open(archive, 'r:') as bundle:
            for rel in missing:
                member = bundle.getmember(rel)
                if not member.isfile():
                    raise SystemExit(f'Invalid file: {rel}')
                staged = Path(tmp) / rel
                staged.parent.mkdir(parents=True, exist_ok=True)
                with bundle.extractfile(member) as src, staged.open('xb') as f:
                    shutil.copyfileobj(src, f, 1024 * 1024)
                check(staged, asset['files'][rel])
                staged.chmod(0o644)
        for rel, dest in missing.items():
            dest.parent.mkdir(parents=True, exist_ok=True)
            os.link(Path(tmp) / rel, dest)


def verify_demo():
    # RC1 predates the integration rebase. Pin the demo separately, never
    # change the historical manifest or report the RC1 audit as passed.
    rc = json.loads((BASE / 'final-candidate/release-candidate-manifest.json').read_text())
    hashes = dict(rc['implementation_sha256'])
    hashes.update({
        'microservices/matching-service/app.py': '971612d0e67e65cf11434043f04836f390bbfbc4fbfc345f738540bb4589c1aa',
        'compose.microservices.yaml': '79b3c0b20ddc537ffad3be03a826a65c5e6073b9b035f9731cc23c9794eefd0f',
    })
    for rel, digest in hashes.items():
        check(ROOT / rel, digest)
    env = ROOT / '.env.product-demo.local'
    if env.exists():
        flags = [line.strip() for line in env.read_text().splitlines()
                 if line.strip().startswith('CVJD_MATCHING_ENABLED')]
        if flags != ['CVJD_MATCHING_ENABLED=false']:
            raise SystemExit('Demo requires CVJD_MATCHING_ENABLED=false')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('model', choices=[*ASSETS, 'all'], nargs='?', default='T0')
    parser.add_argument('--offline', action='store_true')
    args = parser.parse_args()
    for name in ASSETS if args.model == 'all' else [args.model]:
        install(name, args.offline)
        if name == 'T0':
            verify_demo()
        print(name, 'verified for local research')
