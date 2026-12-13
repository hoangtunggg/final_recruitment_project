"""Offline multilingual-e5-small embedding and bounded document chunking."""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
import threading
from collections import OrderedDict
from pathlib import Path
from typing import Iterable

import numpy as np
import torch
import torch.nn.functional as F
from transformers import AutoModel, AutoTokenizer


MODEL_REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3"
MODEL_SHA256 = "1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477"
TOKENIZER_SHA256 = "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"
EMBEDDING_DIMENSIONS = 384
MAX_SEQUENCE_LENGTH = 512
CHUNKING_VERSION = "section-v1-max512"
PREPROCESSING_VERSION = "e5-query-passage-nfc-v1"

SECTION_RE = re.compile(
    r"(?im)^(?:summary|profile|skills?|experience|employment|education|projects?|"
    r"certifications?|requirements?|responsibilities|preferred|"
    r"tóm tắt|hồ sơ|kỹ năng|kinh nghiệm|học vấn|dự án|chứng chỉ|yêu cầu|trách nhiệm|ưu tiên)\b"
)
SPLIT_RE = re.compile(r"\n{2,}|(?<=[.!?])\s+(?=[A-ZÀ-Ỹ0-9])")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def normalize_text(value: str) -> str:
    value = unicodedata.normalize("NFC", str(value or ""))
    value = value.replace("\x00", " ").replace("\r\n", "\n").replace("\r", "\n")
    return re.sub(r"[ \t]+", " ", value).strip()


def _mean_pool(last_hidden_state: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
    mask = attention_mask.unsqueeze(-1).to(last_hidden_state.dtype)
    return (last_hidden_state * mask).sum(dim=1) / mask.sum(dim=1).clamp(min=1e-9)


class E5Embedder:
    """Loads reviewed local safetensors only; never downloads or executes remote code."""

    def __init__(self, model_dir: str | Path, threads: int = 2, cache_size: int = 4096):
        self.model_dir = Path(model_dir).resolve()
        self._verify_artifacts()
        torch.set_num_threads(max(1, threads))
        torch.set_num_interop_threads(1)
        self.tokenizer = AutoTokenizer.from_pretrained(
            self.model_dir, local_files_only=True, trust_remote_code=False
        )
        self.model = AutoModel.from_pretrained(
            self.model_dir, local_files_only=True, trust_remote_code=False, use_safetensors=True
        )
        self.model.eval()
        self.cache_size = max(0, cache_size)
        self._embedding_cache: OrderedDict[str, np.ndarray] = OrderedDict()
        self._cache_lock = threading.Lock()
        if self.model.config.hidden_size != EMBEDDING_DIMENSIONS:
            raise RuntimeError(f"Unexpected embedding dimensions: {self.model.config.hidden_size}")

    def _verify_artifacts(self) -> None:
        manifest_path = self.model_dir / "artifact_manifest.json"
        candidate = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {}
        expected = {
            "model.safetensors": candidate.get("model_sha256", MODEL_SHA256),
            "tokenizer.json": candidate.get("tokenizer_sha256", TOKENIZER_SHA256),
        }
        for name, digest in expected.items():
            path = self.model_dir / name
            if not path.is_file() or sha256(path) != digest:
                raise RuntimeError(f"Missing or unverified E5 artifact: {name}")
        if candidate and candidate.get("base_revision") != MODEL_REVISION:
            raise RuntimeError("Candidate does not declare the reviewed E5 base revision")
        config = json.loads((self.model_dir / "config.json").read_text(encoding="utf-8"))
        if config.get("hidden_size") != EMBEDDING_DIMENSIONS:
            raise RuntimeError("Unexpected E5 configuration")

    def chunks(self, text: str, prefix: str, max_chunks: int = 4) -> tuple[list[str], dict]:
        text = normalize_text(text)
        if not text:
            raise ValueError("Document has no text")
        if len(text) > 100_000:
            raise ValueError("Text exceeds the 100,000-character processing limit")
        prefix_tokens = len(self.tokenizer(prefix, add_special_tokens=False, verbose=False)["input_ids"])
        budget = MAX_SEQUENCE_LENGTH - prefix_tokens - 2
        total_tokens = len(self.tokenizer(text, add_special_tokens=False, verbose=False)["input_ids"])
        if total_tokens <= budget:
            return [f"{prefix}{text}"], {
                "totalTokens": total_tokens, "selectedTokens": total_tokens, "chunks": 1,
                "coverage": 1.0,
            }
        sections = [part.strip() for part in SPLIT_RE.split(text) if part.strip()]
        candidates: list[tuple[int, int, str, int]] = []
        for section_index, section in enumerate(sections):
            ids = self.tokenizer(section, add_special_tokens=False, verbose=False)["input_ids"]
            salience = 4 if SECTION_RE.search(section) else 0
            for offset in range(0, len(ids), budget):
                piece = ids[offset:offset + budget]
                decoded = self.tokenizer.decode(piece, skip_special_tokens=True).strip()
                if decoded:
                    candidates.append((salience, section_index, decoded, len(piece)))
        if not candidates:
            raise ValueError("Document has no tokenizable text")
        mandatory = {0, len(candidates) - 1} if max_chunks > 1 else {0}
        chosen = set(mandatory)
        for index in sorted(range(len(candidates)), key=lambda i: (-candidates[i][0], i)):
            if len(chosen) >= max_chunks:
                break
            chosen.add(index)
        selected = [candidates[i] for i in sorted(chosen)]
        selected_tokens = sum(item[3] for item in selected)
        return [f"{prefix}{item[2]}" for item in selected], {
            "totalTokens": total_tokens, "selectedTokens": selected_tokens,
            "chunks": len(selected), "coverage": selected_tokens / max(1, total_tokens),
        }

    @torch.inference_mode()
    def encode_texts(self, texts: Iterable[str], batch_size: int = 4) -> np.ndarray:
        values = list(texts)
        if not values:
            return np.empty((0, EMBEDDING_DIMENSIONS), np.float32)
        keys = [hashlib.sha256(value.encode("utf-8")).hexdigest() for value in values]
        resolved: dict[str, np.ndarray] = {}
        with self._cache_lock:
            for key in keys:
                if key in self._embedding_cache:
                    resolved[key] = self._embedding_cache[key]
                    self._embedding_cache.move_to_end(key)
        missing_keys, missing_values = [], []
        for key, value in zip(keys, values):
            if key not in resolved and key not in missing_keys:
                missing_keys.append(key); missing_values.append(value)
        outputs = []
        for start in range(0, len(missing_values), batch_size):
            encoded = self.tokenizer(
                missing_values[start:start + batch_size], padding=True, truncation=True,
                max_length=MAX_SEQUENCE_LENGTH, return_tensors="pt",
            )
            hidden = self.model(**encoded).last_hidden_state
            pooled = F.normalize(_mean_pool(hidden, encoded["attention_mask"]), p=2, dim=1)
            outputs.append(pooled.cpu().numpy().astype(np.float32))
        if outputs:
            generated = np.concatenate(outputs)
            with self._cache_lock:
                for key, vector in zip(missing_keys, generated):
                    resolved[key] = vector
                    if self.cache_size:
                        self._embedding_cache[key] = vector
                        self._embedding_cache.move_to_end(key)
                while len(self._embedding_cache) > self.cache_size:
                    self._embedding_cache.popitem(last=False)
        return np.stack([resolved[key] for key in keys]).astype(np.float32, copy=False)

    def encode_document(self, text: str, kind: str, max_chunks: int = 4) -> tuple[np.ndarray, dict]:
        if kind not in {"query", "passage"}:
            raise ValueError("kind must be query or passage")
        chunks, metadata = self.chunks(text, f"{kind}: ", max_chunks=max_chunks)
        vectors = self.encode_texts(chunks)
        vector = vectors.mean(axis=0)
        vector /= max(float(np.linalg.norm(vector)), 1e-12)
        return vector.astype(np.float32), metadata

    def similarity(self, cv: str, jd: str) -> tuple[float, dict]:
        # Retrieval direction: CV is the query looking for a JD passage.
        cv_vector, cv_meta = self.encode_document(cv, "query", max_chunks=4)
        jd_vector, jd_meta = self.encode_document(jd, "passage", max_chunks=3)
        return float(np.dot(cv_vector, jd_vector)), {"cv": cv_meta, "jd": jd_meta}
