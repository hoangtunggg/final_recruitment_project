"""Hash the reproducible GPU package without copying the 470 MB base model."""
import ast
import hashlib,json
from pathlib import Path

FILES=("requirements-e5-gpu.txt","run_e5_lora_gpu.sh","e5_train.py","e5_evaluate.py",
       "e5_compare_domain_trials.py","e5_verify_gpu_package.py","e5_prepare_domain_package.py",
       "e5_gpu_probe.py","e5_export_results.py")
def digest(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def model_constants(path):
    tree=ast.parse(Path(path).read_text(encoding="utf-8"));wanted={"MODEL_REVISION","MODEL_SHA256","TOKENIZER_SHA256"};result={}
    for node in tree.body:
        if isinstance(node,ast.Assign) and len(node.targets)==1 and isinstance(node.targets[0],ast.Name) and node.targets[0].id in wanted:
            result[node.targets[0].id]=ast.literal_eval(node.value)
    if result.keys()!=wanted: raise RuntimeError("Pinned E5 constants are incomplete")
    return result
def main():
    root=Path(__file__).parent;data=root/"artifacts-e5/domain-v3";pins=model_constants(root/"e5_model.py")
    output={"architecture":"multilingual_e5_small","model_revision":pins["MODEL_REVISION"],
      "model_sha256":pins["MODEL_SHA256"],"tokenizer_sha256":pins["TOKENIZER_SHA256"],
      "package_files":{name:{"sha256":digest(root/name),"bytes":(root/name).stat().st_size} for name in FILES},
      "dataset_manifest_sha256":digest(data/"dataset-manifest.json"),
      "locked_v8_opened":False,"network_required_for_dependency_install_only":True,
      "private_data_included":False,"paid_resource_created":False}
    (data/"gpu-package-manifest.json").write_text(json.dumps(output,indent=2),encoding="utf-8")
    print(json.dumps(output,indent=2))
if __name__=="__main__":main()
