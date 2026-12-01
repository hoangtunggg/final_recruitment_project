"""Bounded CPU pairwise fine-tuning of the reviewed multilingual E5 model."""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import time
from collections import defaultdict
from pathlib import Path

import torch
import torch.nn.functional as F
from transformers import AutoModel, AutoTokenizer

from e5_model import MODEL_REVISION, PREPROCESSING_VERSION, sha256


def pool(hidden, mask):
    mask = mask.unsqueeze(-1).to(hidden.dtype)
    return F.normalize((hidden * mask).sum(1) / mask.sum(1).clamp(min=1e-9), p=2, dim=1)


def tokenize(tokenizer, texts, prefix, max_length):
    return tokenizer([prefix + text for text in texts], padding=True, truncation=True,
                     max_length=max_length, return_tensors="pt")


def triplets(path, maximum):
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
            result.append((positive["cv"], negative["cv"], positive["jd"], group_id))
    return result[:maximum]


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
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    random.seed(args.seed); torch.manual_seed(args.seed)
    torch.set_num_threads(args.threads); torch.set_num_interop_threads(1)
    tokenizer = AutoTokenizer.from_pretrained(args.model, local_files_only=True, trust_remote_code=False)
    model = AutoModel.from_pretrained(args.model, local_files_only=True, trust_remote_code=False, use_safetensors=True)
    for parameter in model.parameters(): parameter.requires_grad = False
    for parameter in model.encoder.layer[-1].parameters(): parameter.requires_grad = True
    optimizer = torch.optim.AdamW((p for p in model.parameters() if p.requires_grad), lr=args.learning_rate)
    samples = triplets(args.train, args.max_groups)
    if not samples: raise SystemExit("No usable pairwise groups")
    started = time.perf_counter(); losses = []; steps = 0
    model.train()
    for _ in range(args.epochs):
        random.shuffle(samples)
        for offset in range(0, len(samples), args.batch_size):
            batch = samples[offset:offset + args.batch_size]
            positive = tokenize(tokenizer, [row[0] for row in batch], "query: ", args.max_length)
            negative = tokenize(tokenizer, [row[1] for row in batch], "query: ", args.max_length)
            passage = tokenize(tokenizer, [row[2] for row in batch], "passage: ", args.max_length)
            pos_vector = pool(model(**positive).last_hidden_state, positive["attention_mask"])
            neg_vector = pool(model(**negative).last_hidden_state, negative["attention_mask"])
            jd_vector = pool(model(**passage).last_hidden_state, passage["attention_mask"])
            pos_score = (pos_vector * jd_vector).sum(1)
            neg_score = (neg_vector * jd_vector).sum(1)
            loss = F.relu(args.margin - pos_score + neg_score).mean()
            optimizer.zero_grad(); loss.backward()
            torch.nn.utils.clip_grad_norm_((p for p in model.parameters() if p.requires_grad), 1.0)
            optimizer.step(); losses.append(float(loss)); steps += 1
    destination = Path(args.output); destination.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(destination, safe_serialization=True)
    tokenizer.save_pretrained(destination)
    model_hash = sha256(destination / "model.safetensors")
    tokenizer_hash = sha256(destination / "tokenizer.json")
    manifest = {
        "architecture": "multilingual_e5_small", "base_revision": MODEL_REVISION,
        "model_sha256": model_hash, "tokenizer_sha256": tokenizer_hash,
        "preprocessing_version": PREPROCESSING_VERSION, "objective": "pairwise_margin_ranking",
        "training": {"groups": len(samples), "steps": steps, "epochs": args.epochs,
                     "max_length": args.max_length, "batch_size": args.batch_size,
                     "learning_rate": args.learning_rate, "margin": args.margin,
                     "mean_loss": sum(losses) / len(losses), "seconds": time.perf_counter() - started,
                     "trainable_parameters": sum(p.numel() for p in model.parameters() if p.requires_grad)},
    }
    (destination / "artifact_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
