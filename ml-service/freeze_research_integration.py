"""Verify historical identities and freeze references to the single selected T0 pipeline."""
import json
import subprocess
from pathlib import Path
from dataset_v3_core import sha256_file

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'ml-service/artifacts-e5/final-research-integration-v1'


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    rc=ROOT/'ml-service/artifacts-e5/final-candidate/release-candidate-manifest.json'
    assert sha256_file(rc)=='7059a87bce5355847d15ff6802e9babcec4ac3c00077e4c2814d83d8157c4c9b'
    candidate=json.loads(rc.read_text())
    identities={str(rc.relative_to(ROOT)):sha256_file(rc)}
    for p,expected in candidate['implementation_sha256'].items():
        assert sha256_file(ROOT/p)==expected,p
        identities[p]=expected
    for name in ('dataset-v3','research-prototype-v1','t0-fp-optimization-v1'):
        path=ROOT/f'ml-service/artifacts-e5/{name}'
        manifest=path/('manifests/PROVENANCE_MANIFEST.json' if name=='dataset-v3' else 'PROVENANCE_MANIFEST.json')
        m=json.loads(manifest.read_text())
        for r in m['files']:
            p=Path(r['path']) if Path(r['path']).is_absolute() else path/r['path']
            assert sha256_file(p)==r['sha256'],p
        identities[str(manifest.relative_to(ROOT))]=sha256_file(manifest)
    state_path=ROOT/'ml-service/artifacts-e5/domain-v3/locked-v8-evaluation-state.json'
    state=json.loads(state_path.read_text());assert state['status']=='COMPLETE' and state['evaluations']==1
    identities[str(state_path.relative_to(ROOT))]=sha256_file(state_path)
    for name in ('model.safetensors','tokenizer.json'):
        p=ROOT/'ml-service/artifacts-e5/pretrained'/name
        identities[str(p.relative_to(ROOT))]=sha256_file(p)
    assert identities['ml-service/artifacts-e5/pretrained/model.safetensors']==candidate['model']['model_sha256']
    assert identities['ml-service/artifacts-e5/pretrained/tokenizer.json']==candidate['model']['tokenizer_sha256']
    frozen={'id':'final-research-t0-v1','selection':'Pretrained T0 + frozen hybrid/hard constraints',
            'model':candidate['model'],'scoring':candidate['scoring'],'immutable_identities':identities,
            'dataset':'SYNTHETIC_RESEARCH_LIMITED','real_data_acquisition':'DATASET_BLOCKED',
            'production':'BLOCKED','locked_state':{'status':state['status'],'evaluations':state['evaluations']}}
    path=OUT/'FROZEN_RESEARCH_MODEL.json'
    if path.exists():assert json.loads(path.read_text())==frozen,'Frozen research identity changed'
    else:path.write_text(json.dumps(frozen,indent=2)+'\n')
    image_names=('job-portal-matching-e5:requirement-v2','pgvector/pgvector:pg16-bookworm','redis:7.4.2-alpine','jobportal-ms-test-api-gateway:latest')
    images={name:subprocess.check_output(['docker','image','inspect',name,'--format','{{.Id}}'],text=True).strip() for name in image_names}
    image_manifest=OUT/'IMAGE_IDENTITIES.json'
    if image_manifest.exists():assert json.loads(image_manifest.read_text())==images,'Research image identity changed'
    else:image_manifest.write_text(json.dumps(images,indent=2)+'\n')
    print(json.dumps({'frozen_manifest_sha256':sha256_file(path),'verified_historical_identities':len(identities)}))


if __name__=='__main__':main()
