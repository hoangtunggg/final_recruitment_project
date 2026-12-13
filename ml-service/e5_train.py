"""Resource-bounded pairwise fine-tuning of the reviewed multilingual E5 model."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import random
import statistics
import threading
import time
from collections import Counter, defaultdict
from pathlib import Path

import torch
import torch.nn.functional as F
import psutil
from transformers import AutoModel, AutoTokenizer

from e5_model import MODEL_REVISION, PREPROCESSING_VERSION, sha256


def native_bf16_supported() -> bool:
    if not torch.cuda.is_available(): return False
    major, _ = torch.cuda.get_device_capability(0)
    return major >= 8 and torch.cuda.is_bf16_supported()


def pool(hidden, mask):
    mask = mask.unsqueeze(-1).to(hidden.dtype)
    return F.normalize((hidden * mask).sum(1) / mask.sum(1).clamp(min=1e-9), p=2, dim=1)


def tokenize(tokenizer, texts, prefix, max_length):
    prefixes = [prefix] * len(texts) if isinstance(prefix, str) else prefix
    if len(prefixes) != len(texts):
        raise ValueError("Each text must have exactly one E5 prefix")
    values = [item_prefix + text for item_prefix, text in zip(prefixes, texts)]
    # Preserve both boundaries: long-positive evidence is at the document tail,
    # which head-only truncation previously removed completely.
    if hasattr(tokenizer, "prepare_for_model") and hasattr(tokenizer, "pad"):
        raw = tokenizer(values, add_special_tokens=False, truncation=False, verbose=False)["input_ids"]
        budget = max_length - tokenizer.num_special_tokens_to_add(pair=False)
        features = []
        for token_ids in raw:
            if len(token_ids) > budget:
                head = budget // 2
                token_ids = token_ids[:head] + token_ids[-(budget - head):]
            features.append(tokenizer.prepare_for_model(token_ids, add_special_tokens=True,
                                                        truncation=False, return_attention_mask=True))
        return tokenizer.pad(features, padding=True, max_length=max_length, return_tensors="pt")
    return tokenizer(values, padding=True, truncation=True, max_length=max_length, return_tensors="pt")


def triplets(path, maximum):
    first = json.loads(next(Path(path).open(encoding="utf-8")))
    if {"anchor", "positive", "negative"} <= first.keys():
        rows = [json.loads(line) for line in Path(path).open(encoding="utf-8")]
        # Package files can contain several tasks per source group.  A raw prefix
        # slice made requirement-only T2 see 34/128 groups and multitask T3 see
        # 64/128 while the manifest reported 128. Select one deterministic
        # example per group and retain a requirement task whenever that group has
        # one, maximizing task diversity at full source-group coverage.
        grouped = defaultdict(list)
        for row in rows:
            grouped[row.get("source_group", row.get("id"))].append(row)
        selected = []
        for group in grouped:
            candidates = grouped[group]
            tasks = sorted({row.get("task", "requirement") for row in candidates})
            wanted = "requirement" if "requirement" in tasks else tasks[0]
            selected.append(next(row for row in candidates if row.get("task", "requirement") == wanted))
            if len(selected) >= maximum:
                break
        return [{"anchor": row["anchor"], "positive": row["positive"], "negative": row["negative"],
                 "group": row.get("source_group", row.get("id")),
                 "task": row.get("task", "requirement"),
                 "anchor_prefix": row.get("anchor_prefix", "query: "),
                 "evidence_prefix": row.get("evidence_prefix", "passage: ")} for row in selected]
    groups = defaultdict(list)
    for line in Path(path).open(encoding="utf-8"):
        row = json.loads(line)
        groups[row["jd_group"]].append(row)
    result = []
    for group_id in sorted(groups, key=lambda value: hashlib.sha256(value.encode()).hexdigest()):
        positive = max(groups[group_id], key=lambda row: float(row.get("grade", row["label"])))
        negatives = [row for row in groups[group_id] if float(row.get("grade", row["label"])) < .5]
        if negatives:
            negative = max(negatives, key=lambda row: float(row.get("grade", row["label"])))
            result.append({"anchor": positive["jd"], "positive": positive["cv"], "negative": negative["cv"],
                           "group": group_id, "anchor_prefix": "passage: ", "evidence_prefix": "query: "})
    return result[:maximum]


def sample_inventory(path, selected):
    rows = [json.loads(line) for line in Path(path).open(encoding="utf-8")]
    if {"anchor", "positive", "negative"} <= rows[0].keys():
        available_groups = {row.get("source_group", row.get("id")) for row in rows}
        available_tasks = Counter(row.get("task", "requirement") for row in rows)
    else:
        available_groups = {row["jd_group"] for row in rows}
        available_tasks = Counter({"document": len(available_groups)})
    selected_groups = {row["group"] for row in selected}
    canonical = json.dumps([{key: row.get(key) for key in ("group", "task", "anchor", "positive", "negative")}
                            for row in selected], ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return {"available_examples": len(rows), "available_groups": len(available_groups),
            "selected_examples": len(selected), "selected_groups": len(selected_groups),
            "distinct_group_coverage": len(selected_groups) / max(1, len(available_groups)),
            "available_tasks": dict(available_tasks),
            "selected_tasks": dict(Counter(row.get("task", "document") for row in selected)),
            "selected_sha256": hashlib.sha256(canonical.encode()).hexdigest()}


def truncation_statistics(tokenizer, samples, max_length):
    values = []
    for row in samples:
        for field, prefix_key in (("anchor", "anchor_prefix"), ("positive", "evidence_prefix"),
                                  ("negative", "evidence_prefix")):
            token_count = len(tokenizer(row[prefix_key] + row[field], add_special_tokens=True,
                                        truncation=False, verbose=False)["input_ids"])
            values.append({"field": field, "tokens": token_count, "truncated": token_count > max_length,
                           "retained_ratio": min(token_count, max_length) / max(1, token_count)})
    tokens = sorted(item["tokens"] for item in values)
    return {"strategy": "balanced-head-tail-v1", "sequences": len(values),
            "truncated_sequences": sum(item["truncated"] for item in values),
            "truncated_by_field": dict(Counter(item["field"] for item in values if item["truncated"])),
            "token_length_p50": statistics.median(tokens),
            "token_length_p95": tokens[max(0, int(.95 * len(tokens)) - 1)], "token_length_max": max(tokens),
            "mean_retained_ratio": statistics.mean(item["retained_ratio"] for item in values)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--train", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--max-groups", type=int, default=96)
    parser.add_argument("--max-length", type=int, default=192)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--learning-rate", type=float, default=2e-5)
    parser.add_argument("--margin", type=float, default=.12)
    parser.add_argument("--mode", choices=("lora8", "lora16", "partial1", "partial2", "partial4"), default="partial1")
    parser.add_argument("--gradient-accumulation", type=int, default=4)
    parser.add_argument("--validation")
    parser.add_argument("--max-validation", type=int, default=256)
    parser.add_argument("--patience", type=int, default=2)
    parser.add_argument("--task-lambda", type=float, default=.5,
                        help="Document contribution in multitask batches; requirement uses 1-lambda")
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    parser.add_argument("--mixed-precision", choices=("auto", "no", "fp16", "bf16"), default="auto")
    parser.add_argument("--resume", action="store_true",
                        help="Resume from OUTPUT/training_state.pt when it exists")
    args = parser.parse_args()
    os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    random.seed(args.seed); torch.manual_seed(args.seed)
    if torch.cuda.is_available(): torch.cuda.manual_seed_all(args.seed)
    torch.use_deterministic_algorithms(True)
    if hasattr(torch.backends, "cudnn"): torch.backends.cudnn.benchmark = False
    torch.set_num_threads(args.threads); torch.set_num_interop_threads(1)
    tokenizer = AutoTokenizer.from_pretrained(args.model, local_files_only=True, trust_remote_code=False)
    model = AutoModel.from_pretrained(args.model, local_files_only=True, trust_remote_code=False, use_safetensors=True)
    device = "cuda" if args.device == "auto" and torch.cuda.is_available() else args.device
    if device == "auto": device = "cpu"
    if device == "cuda" and not torch.cuda.is_available(): raise SystemExit("CUDA requested but unavailable")
    precision = args.mixed_precision
    if precision == "auto": precision = "bf16" if device == "cuda" and native_bf16_supported() else ("fp16" if device == "cuda" else "no")
    if device != "cuda" and precision != "no": raise SystemExit("Mixed precision is supported only with CUDA")
    if precision == "bf16" and not native_bf16_supported(): raise SystemExit("Native BF16 requested but unsupported by this GPU")
    amp_dtype = {"fp16": torch.float16, "bf16": torch.bfloat16}.get(precision)
    scaler = torch.amp.GradScaler("cuda", enabled=precision == "fp16")
    model.to(device)
    inspected_targets = sorted({name.rsplit(".", 1)[-1] for name, _ in model.named_modules()
                                if name.endswith(("attention.self.query", "attention.self.value"))})
    if args.mode.startswith("lora"):
        try:
            from peft import LoraConfig, get_peft_model
        except ImportError as exc:
            raise SystemExit("LoRA mode requires the pinned peft dependency") from exc
        rank = int(args.mode.removeprefix("lora"))
        model = get_peft_model(model, LoraConfig(r=rank, lora_alpha=rank * 2, lora_dropout=.05,
                                                  target_modules=inspected_targets, bias="none"))
    else:
        for parameter in model.parameters(): parameter.requires_grad = False
        layer_count = int(args.mode.removeprefix("partial"))
        for parameter in model.encoder.layer[-layer_count:].parameters(): parameter.requires_grad = True
    trainable_parameters = sum(p.numel() for p in model.parameters() if p.requires_grad)
    optimizer = torch.optim.AdamW((p for p in model.parameters() if p.requires_grad), lr=args.learning_rate)
    samples = triplets(args.train, args.max_groups)
    validation_samples = triplets(args.validation, args.max_validation) if args.validation else []
    if not samples: raise SystemExit("No usable pairwise groups")
    sampling = sample_inventory(args.train, samples)
    validation_sampling = sample_inventory(args.validation, validation_samples) if args.validation else None
    truncation = truncation_statistics(tokenizer, samples, args.max_length)
    destination = Path(args.output); destination.mkdir(parents=True, exist_ok=True)
    state_path = destination / "training_state.pt"
    started = time.perf_counter(); losses = []; steps = 0; optimizer_steps = 0; seen_examples = 0
    finite_loss_checks = 0; finite_gradient_checks = 0; maximum_gradient_norm = 0.0
    resource_samples = []; stop_monitor = threading.Event(); process = psutil.Process()
    swap_start = psutil.swap_memory(); disk_start = psutil.disk_io_counters()
    def monitor():
        while not stop_monitor.wait(.5):
            memory = psutil.virtual_memory(); swap = psutil.swap_memory()
            resource_samples.append({"rss_mb": process.memory_info().rss / 1048576,
                                     "available_mb": memory.available / 1048576,
                                     "swap_used_mb": swap.used / 1048576,
                                     "cpu_percent": process.cpu_percent()})
    monitor_thread = threading.Thread(target=monitor, daemon=True); monitor_thread.start()
    def validation_loss():
        if not validation_samples: return None
        model.eval(); values=[]
        with torch.inference_mode():
            for row in validation_samples:
                batches=[]
                for field,prefix in (("anchor","anchor_prefix"),("positive","evidence_prefix"),("negative","evidence_prefix")):
                    item=tokenize(tokenizer,[row[field]],row[prefix],args.max_length)
                    batches.append({key:value.to(device) for key,value in item.items()})
                anchor,positive,negative=batches
                with torch.autocast(device_type=device, dtype=amp_dtype, enabled=amp_dtype is not None):
                    av=pool(model(**anchor).last_hidden_state,anchor["attention_mask"])
                    pv=pool(model(**positive).last_hidden_state,positive["attention_mask"])
                    nv=pool(model(**negative).last_hidden_state,negative["attention_mask"])
                values.append(float(F.relu(args.margin-(pv*av).sum(1)+(nv*av).sum(1)).mean().detach()))
        model.train(); return sum(values)/len(values)
    history=[];best_validation=float("inf");best_parameters=None;stale_epochs=0;start_epoch=0;elapsed_before=0.0
    signature={"base_revision":MODEL_REVISION,"mode":args.mode,"max_length":args.max_length,
               "batch_size":args.batch_size,"gradient_accumulation":args.gradient_accumulation,
               "learning_rate":args.learning_rate,"margin":args.margin,"task_lambda":args.task_lambda,
               "seed":args.seed,"mixed_precision":precision,"max_groups":args.max_groups,
               "max_validation":args.max_validation,"patience":args.patience,
               "truncation":"balanced-head-tail-v1","checkpoint_version":2,
               "train_sha256":sha256(Path(args.train)),"validation_sha256":sha256(Path(args.validation)) if args.validation else None}
    if args.resume and state_path.is_file():
        state=torch.load(state_path,map_location=device,weights_only=False)
        if state.get("signature")!=signature: raise SystemExit("Resume state is incompatible with this training configuration")
        named=dict(model.named_parameters())
        for name,value in state["trainable_parameters"].items(): named[name].data.copy_(value.to(named[name].device))
        optimizer.load_state_dict(state["optimizer"]);scaler.load_state_dict(state.get("scaler",{}))
        start_epoch=state["next_epoch"];history=state["history"];losses=state["losses"]
        steps=state["steps"];optimizer_steps=state["optimizer_steps"];seen_examples=state["seen_examples"]
        best_validation=state["best_validation"];best_parameters=state["best_parameters"];stale_epochs=state["stale_epochs"]
        elapsed_before=float(state.get("elapsed_seconds",0.0))
        random.setstate(state["random_state"])
        torch.set_rng_state(state["torch_rng_state"].cpu())
        if device=="cuda": torch.cuda.set_rng_state_all([value.cpu() for value in state["cuda_rng_state_all"]])
        finite_loss_checks=state.get("finite_loss_checks",0);finite_gradient_checks=state.get("finite_gradient_checks",0)
        maximum_gradient_norm=float(state.get("maximum_gradient_norm",0.0))
    def save_state(next_epoch):
        payload={"signature":signature,"next_epoch":next_epoch,"history":history,"losses":losses,
                 "steps":steps,"optimizer_steps":optimizer_steps,"seen_examples":seen_examples,
                 "best_validation":best_validation,"best_parameters":best_parameters,"stale_epochs":stale_epochs,
                 "elapsed_seconds":elapsed_before+time.perf_counter()-started,
                 "random_state":random.getstate(),"optimizer":optimizer.state_dict(),"scaler":scaler.state_dict(),
                 "scheduler":None,"torch_rng_state":torch.get_rng_state(),
                 "cuda_rng_state_all":torch.cuda.get_rng_state_all() if device=="cuda" else None,
                 "finite_loss_checks":finite_loss_checks,"finite_gradient_checks":finite_gradient_checks,
                 "maximum_gradient_norm":maximum_gradient_norm,
                 "trainable_parameters":{name:parameter.detach().cpu() for name,parameter in model.named_parameters() if parameter.requires_grad}}
        temporary=state_path.with_suffix(".tmp");torch.save(payload,temporary);temporary.replace(state_path)
    model.train()
    optimizer.zero_grad()
    try:
        for epoch in range(start_epoch,args.epochs):
            random.shuffle(samples)
            epoch_losses=[]
            for offset in range(0, len(samples), args.batch_size):
                batch = samples[offset:offset + args.batch_size]
                anchor = tokenize(tokenizer, [row["anchor"] for row in batch],
                                  [row["anchor_prefix"] for row in batch], args.max_length)
                positive = tokenize(tokenizer, [row["positive"] for row in batch],
                                    [row["evidence_prefix"] for row in batch], args.max_length)
                negative = tokenize(tokenizer, [row["negative"] for row in batch],
                                    [row["evidence_prefix"] for row in batch], args.max_length)
                anchor = {key: value.to(device) for key, value in anchor.items()}
                positive = {key: value.to(device) for key, value in positive.items()}
                negative = {key: value.to(device) for key, value in negative.items()}
                with torch.autocast(device_type=device, dtype=amp_dtype, enabled=amp_dtype is not None):
                    anchor_vector = pool(model(**anchor).last_hidden_state, anchor["attention_mask"])
                    pos_vector = pool(model(**positive).last_hidden_state, positive["attention_mask"])
                    neg_vector = pool(model(**negative).last_hidden_state, negative["attention_mask"])
                    pos_score = (pos_vector * anchor_vector).sum(1)
                    neg_score = (neg_vector * anchor_vector).sum(1)
                    per_example = F.relu(args.margin - pos_score + neg_score)
                    task_weights = torch.tensor([args.task_lambda if row.get("task")=="document" else 1-args.task_lambda
                                                 for row in batch],device=device,dtype=per_example.dtype)
                    loss = (per_example * task_weights).sum() / task_weights.sum().clamp(min=1e-9)
                if not torch.isfinite(loss): raise RuntimeError("Non-finite training loss")
                finite_loss_checks += 1
                scaler.scale(loss / args.gradient_accumulation).backward()
                loss_value = float(loss.detach())
                losses.append(loss_value); epoch_losses.append(loss_value); steps += 1; seen_examples += len(batch)
                if steps % args.gradient_accumulation == 0 or offset + args.batch_size >= len(samples):
                    scaler.unscale_(optimizer)
                    norm = torch.nn.utils.clip_grad_norm_((p for p in model.parameters() if p.requires_grad), 1.0)
                    if not torch.isfinite(norm): raise RuntimeError("Non-finite gradients")
                    finite_gradient_checks += 1; maximum_gradient_norm=max(maximum_gradient_norm,float(norm.detach()))
                    scaler.step(optimizer);scaler.update();optimizer.zero_grad();optimizer_steps += 1
            current_validation=validation_loss()
            if current_validation is not None and not math.isfinite(current_validation):
                raise RuntimeError("Non-finite validation loss")
            history.append({"epoch":epoch+1,"train_loss":sum(epoch_losses)/len(epoch_losses),
                            "validation_loss":current_validation})
            if current_validation is not None:
                if current_validation < best_validation-1e-5:
                    best_validation=current_validation;stale_epochs=0
                    best_parameters={name:parameter.detach().cpu().clone() for name,parameter in model.named_parameters() if parameter.requires_grad}
                else:
                    stale_epochs+=1
            save_state(epoch+1)
            print(json.dumps({"epoch":epoch+1,"train_loss":history[-1]["train_loss"],
                              "validation_loss":current_validation,"optimizer_steps":optimizer_steps,
                              "examples_seen":seen_examples}),flush=True)
            if current_validation is not None and stale_epochs>=args.patience: break
    finally:
        stop_monitor.set(); monitor_thread.join(timeout=2)
    if best_parameters:
        for name,parameter in model.named_parameters():
            if name in best_parameters: parameter.data.copy_(best_parameters[name].to(parameter.device))
    merge_verification=None
    if args.mode.startswith("lora"):
        model.eval()
        check=tokenize(tokenizer,[samples[0]["anchor"]],samples[0]["anchor_prefix"],args.max_length)
        check={key:value.to(device) for key,value in check.items()}
        with torch.inference_mode(): before=pool(model(**check).last_hidden_state,check["attention_mask"])
        model=model.merge_and_unload();model.eval()
        with torch.inference_mode(): after=pool(model(**check).last_hidden_state,check["attention_mask"])
        merge_verification={"cosine":float((before*after).sum()),
                            "max_abs_drift":float((before-after).abs().max())}
        if merge_verification["max_abs_drift"]>1e-5: raise RuntimeError("Merged LoRA drift exceeds tolerance")
    training_seconds = elapsed_before + time.perf_counter() - started
    model.save_pretrained(destination, safe_serialization=True)
    tokenizer.save_pretrained(destination)
    model_hash = sha256(destination / "model.safetensors")
    tokenizer_hash = sha256(destination / "tokenizer.json")
    manifest = {
        "architecture": "multilingual_e5_small", "base_revision": MODEL_REVISION,
        "model_sha256": model_hash, "tokenizer_sha256": tokenizer_hash,
        "preprocessing_version": PREPROCESSING_VERSION, "objective": "pairwise_margin_ranking",
        "training": {"groups": len({row["group"] for row in samples}), "examples": len(samples),
                     "steps": steps, "optimizer_steps": optimizer_steps,
                     "requested_epochs": args.epochs, "actual_epochs": len(history), "mode": args.mode,
                     "device": device,
                     "mixed_precision": precision, "resumed_from_epoch": start_epoch,
                     "max_length": args.max_length, "batch_size": args.batch_size,
                     "gradient_accumulation": args.gradient_accumulation,
                     "truncation": truncation, "sampling": sampling,
                     "validation_sampling": validation_sampling, "seed": args.seed,
                     "task_lambda": args.task_lambda,
                     "learning_rate": args.learning_rate, "margin": args.margin,
                     "mean_loss": sum(losses) / len(losses), "seconds": training_seconds,
                     "examples_seen": seen_examples,
                     "examples_per_second": seen_examples / max(training_seconds, 1e-9),
                     "trainable_parameters": trainable_parameters,
                     "lora_target_modules": inspected_targets if args.mode.startswith("lora") else None,
                     "validation_examples": len(validation_samples), "patience": args.patience,
                     "history": history, "best_validation_loss": None if best_validation==float("inf") else best_validation},
        "checkpoint": {"version": 2, "optimizer_state": True, "scheduler": None,
                       "scaler_state": precision == "fp16", "python_rng_state": True,
                       "torch_rng_state": True, "cuda_rng_state": device == "cuda"},
        "finite_checks": {"loss_checks": finite_loss_checks, "gradient_checks": finite_gradient_checks,
                          "maximum_preclip_gradient_norm": maximum_gradient_norm},
        "merge_verification": merge_verification,
        "resources": {"peak_rss_mb": max((x["rss_mb"] for x in resource_samples), default=process.memory_info().rss / 1048576),
                      "minimum_available_mb": min((x["available_mb"] for x in resource_samples), default=psutil.virtual_memory().available / 1048576),
                      "peak_swap_used_mb": max((x["swap_used_mb"] for x in resource_samples), default=psutil.swap_memory().used / 1048576),
                      "mean_cpu_percent": sum(x["cpu_percent"] for x in resource_samples) / max(1, len(resource_samples)),
                      "swap_in_delta_bytes": max(0, psutil.swap_memory().sin - swap_start.sin),
                      "swap_out_delta_bytes": max(0, psutil.swap_memory().sout - swap_start.sout),
                      "disk_read_delta_bytes": max(0, psutil.disk_io_counters().read_bytes - disk_start.read_bytes),
                      "disk_write_delta_bytes": max(0, psutil.disk_io_counters().write_bytes - disk_start.write_bytes),
                      "gpu_peak_allocated_mb": torch.cuda.max_memory_allocated() / 1048576 if device=="cuda" else None,
                      "gpu_peak_reserved_mb": torch.cuda.max_memory_reserved() / 1048576 if device=="cuda" else None},
    }
    (destination / "artifact_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
