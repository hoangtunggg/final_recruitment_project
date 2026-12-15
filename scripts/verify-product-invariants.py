"""Only frozen manifests, implementation files and lock metadata; no benchmark data/results."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPECTED = '7059a87bce5355847d15ff6802e9babcec4ac3c00077e4c2814d83d8157c4c9b'


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def verify():
    manifest = ROOT / 'ml-service/artifacts-e5/final-candidate/release-candidate-manifest.json'
    assert digest(manifest) == EXPECTED, 'RC1 manifest changed'
    candidate = json.loads(manifest.read_text())
    checked = {}
    for name, sha in candidate['implementation_sha256'].items():
        assert digest(ROOT / name) == sha, name
        checked[name] = sha
    for name, sha in {
        'ml-service/artifacts-e5/pretrained/model.safetensors': candidate['model']['model_sha256'],
        'ml-service/artifacts-e5/pretrained/tokenizer.json': candidate['model']['tokenizer_sha256'],
        'ml-service/artifacts-e5/final-candidate/calibration.json': candidate['scoring']['calibration_sha256'],
    }.items():
        assert digest(ROOT / name) == sha, name
        checked[name] = sha
    state = ROOT / 'ml-service/artifacts-e5/domain-v3/locked-v8-evaluation-state.json'
    metadata = json.loads(state.read_text())
    assert metadata['status'] == 'COMPLETE' and metadata['evaluations'] == 1
    checked[str(state.relative_to(ROOT))] = digest(state)
    env = ROOT / '.env.product-demo.local'
    if env.exists():
        assert 'CVJD_MATCHING_ENABLED=false' in env.read_text().splitlines()
    return {'rc1': EXPECTED, 'verified_files': checked, 'locked_state': 'COMPLETE', 'evaluations': 1, 'production_matching_enabled': False}


if __name__ == '__main__':
    print(json.dumps(verify(), indent=2))
