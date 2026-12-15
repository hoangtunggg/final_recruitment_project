"""Compare full scorer responses and raw-vector digests for all existing demo fixtures."""
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parent/'artifacts-e5/inference-performance-v1'


def main():
    base=json.loads((ROOT/'baseline-t2-predictions.json').read_text())
    result={}
    for label in ('reuse-t2','reuse-t1','ordered-reuse-t2'):
        path=ROOT/f'{label}-predictions.json'
        if not path.exists():continue
        candidate=json.loads(path.read_text())
        errors=[]
        def compare(a,b,path=''):
            if type(a)!=type(b):errors.append(path+':type');return
            if isinstance(a,dict):
                if a.keys()!=b.keys():errors.append(path+':keys');return
                for key in a:compare(a[key],b[key],path+'/'+key)
            elif isinstance(a,list):
                if len(a)!=len(b):errors.append(path+':length');return
                for i,(x,y) in enumerate(zip(a,b)):compare(x,y,path+f'/{i}')
            elif a!=b:errors.append(path)
        compare(base,candidate)
        profile=json.loads((ROOT/f'{label}-initial-profile.json').read_text())['requests'][-3:]
        old=json.loads((ROOT/'baseline-t2-initial-profile.json').read_text())['requests'][-3:]
        embedding_equal=all(a['embedding_digests']==b['embedding_digests'] for a,b in zip(old,profile))
        result[label]={'full_response_exact_equal':not errors,'differences':errors,'raw_embedding_digest_exact_equal':embedding_equal,
                      'all_three_fixtures':len(candidate)==3,'parity_pass':not errors and embedding_equal}
        development=ROOT/('DEVELOPMENT_PARITY.json' if label=='ordered-reuse-t2' else
            'DEVELOPMENT_PARITY-reuse-t1-rejected.json' if label=='reuse-t1' else 'DEVELOPMENT_PARITY-per-text-reuse-rejected.json')
        if development.exists():
            result[label]['development_parity_pass']=json.loads(development.read_text())['all_pass']
            result[label]['parity_pass'] &= result[label]['development_parity_pass']
    (ROOT/'PREDICTION_PARITY_REPORT.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result))


if __name__=='__main__':main()
