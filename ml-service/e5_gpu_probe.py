"""Bounded LoRA activation-memory probe used before cloud training."""
import argparse,json,time
from pathlib import Path
import torch
from peft import LoraConfig,get_peft_model
from transformers import AutoModel,AutoTokenizer
from e5_train import pool

def native_bf16_supported():
    major,_=torch.cuda.get_device_capability(0)
    return major>=8 and torch.cuda.is_bf16_supported()

def main():
    p=argparse.ArgumentParser();p.add_argument("--model",required=True);p.add_argument("--output",required=True)
    p.add_argument("--max-length",type=int,default=192);p.add_argument("--max-batch",type=int,default=8);args=p.parse_args()
    if not torch.cuda.is_available():raise SystemExit("CUDA GPU unavailable")
    tokenizer=AutoTokenizer.from_pretrained(args.model,local_files_only=True,trust_remote_code=False)
    base=AutoModel.from_pretrained(args.model,local_files_only=True,trust_remote_code=False,use_safetensors=True)
    model=get_peft_model(base,LoraConfig(r=8,lora_alpha=16,lora_dropout=.05,target_modules=["query","value"],bias="none")).cuda().train()
    precision="bf16" if native_bf16_supported() else "fp16";dtype=torch.bfloat16 if precision=="bf16" else torch.float16
    results=[]
    for batch in (1,2,4,8):
        if batch>args.max_batch:break
        try:
            model.zero_grad(set_to_none=True);torch.cuda.empty_cache();torch.cuda.reset_peak_memory_stats();started=time.perf_counter()
            encoded=tokenizer(["query: GPU memory probe "+("token "*args.max_length)]*batch,padding=True,truncation=True,max_length=args.max_length,return_tensors="pt")
            encoded={key:value.cuda() for key,value in encoded.items()}
            with torch.autocast("cuda",dtype=dtype):
                vectors=[pool(model(**encoded).last_hidden_state,encoded["attention_mask"]) for _ in range(3)]
                loss=sum(vector.square().mean() for vector in vectors)
            loss.backward();torch.cuda.synchronize()
            results.append({"batch_size":batch,"status":"PASS","seconds":time.perf_counter()-started,
                            "peak_allocated_mb":torch.cuda.max_memory_allocated()/1048576,
                            "peak_reserved_mb":torch.cuda.max_memory_reserved()/1048576})
        except torch.OutOfMemoryError:
            results.append({"batch_size":batch,"status":"OOM"});model.zero_grad(set_to_none=True);torch.cuda.empty_cache();break
    passed=[row["batch_size"] for row in results if row["status"]=="PASS"]
    if not passed:raise SystemExit("No safe LoRA batch size found")
    properties=torch.cuda.get_device_properties(0)
    output={"device":properties.name,"gpu_memory_mb":properties.total_memory/1048576,"torch":torch.__version__,
            "cuda":torch.version.cuda,"mixed_precision":precision,"max_length":args.max_length,
            "recommended_batch_size":max(passed),"results":results}
    Path(args.output).parent.mkdir(parents=True,exist_ok=True);Path(args.output).write_text(json.dumps(output,indent=2),encoding="utf-8")
    print(json.dumps(output,indent=2))
if __name__=="__main__":main()
