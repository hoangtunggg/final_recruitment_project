"""Deterministic, dependency-free primitives for the CV/JD Dataset V3 pipeline."""

from __future__ import annotations

import hashlib
import math
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

SCHEMA_VERSION = "jobportal-cvjd-v3"
ZERO_WIDTH = re.compile(r"[\u200b-\u200f\u2060\ufeff]")
SPACE = re.compile(r"[^\S\n]+")
BLANKS = re.compile(r"\n{3,}")
TOKEN = re.compile(r"[^\W_]+(?:[+#.-][^\W_]+)*", re.UNICODE)
PII_PATTERNS = {
    "email": re.compile(r"(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b"),
    "phone": re.compile(r"(?<!\d)(?:\+?84|0)[\s.()-]?(?:\d[\s.()-]?){8,10}(?!\d)"),
    "url": re.compile(r"(?i)\b(?:https?://|www\.)\S+"),
    "id_number": re.compile(r"(?<!\d)\d{9,12}(?!\d)"),
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path, chunk_size: int = 1024 * 1024) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(chunk_size), b""):
            digest.update(chunk)
    return digest.hexdigest()


def normalize_text(value: str) -> str:
    value = unicodedata.normalize("NFC", value or "")
    value = ZERO_WIDTH.sub("", value).replace("\r\n", "\n").replace("\r", "\n")
    value = "\n".join(SPACE.sub(" ", line).strip() for line in value.split("\n"))
    return BLANKS.sub("\n\n", value).strip()


def normalized_hash(value: str) -> str:
    return sha256_bytes(normalize_text(value).casefold().encode("utf-8"))


def deterministic_id(kind: str, source_id: str, revision: str, external_id: str) -> str:
    payload = "\0".join((SCHEMA_VERSION, kind, source_id, revision, external_id))
    return f"{kind}_{sha256_bytes(payload.encode())[:24]}"


def scan_pii(text: str) -> dict[str, list[str]]:
    return {name: sorted(set(pattern.findall(text))) for name, pattern in PII_PATTERNS.items() if pattern.search(text)}


def anonymize_pii(text: str) -> tuple[str, dict[str, int]]:
    result = text
    counts: dict[str, int] = {}
    for name, pattern in PII_PATTERNS.items():
        hits = list(pattern.finditer(result))
        if hits:
            counts[name] = len(hits)
            result = pattern.sub(f"[REDACTED_{name.upper()}]", result)
    return result, counts


def tokens(text: str) -> set[str]:
    return {match.group(0).casefold() for match in TOKEN.finditer(normalize_text(text)) if len(match.group(0)) > 1}


def jaccard(left: set[str], right: set[str]) -> float:
    union = left | right
    return len(left & right) / len(union) if union else 1.0


def minhash_signature(values: set[str], permutations: int = 64) -> tuple[int, ...]:
    if not values:
        return (0,) * permutations
    signature = []
    for seed in range(permutations):
        signature.append(min(int.from_bytes(hashlib.blake2b(f"{seed}\0{v}".encode(), digest_size=8).digest(), "big") for v in values))
    return tuple(signature)


def near_duplicate_pairs(
    documents: list[dict], threshold: float = 0.80, permutations: int = 64,
    bands: int = 8, max_documents: int = 5000, max_pairs: int = 20000,
) -> list[dict]:
    """LSH candidate generation followed by exact token Jaccard verification."""
    if len(documents) > max_documents:
        raise ValueError(f"bounded near-duplicate check allows at most {max_documents} documents")
    token_sets = {row["document_id"]: tokens(row["text"]) for row in documents}
    signatures = {key: minhash_signature(value, permutations) for key, value in token_sets.items()}
    rows_per_band = permutations // bands
    buckets: dict[tuple[int, tuple[int, ...]], list[str]] = defaultdict(list)
    for key, signature in signatures.items():
        for band in range(bands):
            start = band * rows_per_band
            buckets[(band, signature[start:start + rows_per_band])].append(key)
    candidates: set[tuple[str, str]] = set()
    for members in buckets.values():
        if len(members) < 2:
            continue
        members = sorted(members)
        for index, left in enumerate(members):
            for right in members[index + 1:]:
                candidates.add((left, right))
                if len(candidates) > max_pairs:
                    raise ValueError(f"bounded near-duplicate check exceeded {max_pairs} candidate pairs")
    output = []
    for left, right in sorted(candidates):
        score = jaccard(token_sets[left], token_sets[right])
        if score >= threshold:
            output.append({"left": left, "right": right, "jaccard": score})
    return output


def bounded_tfidf_cosine(documents: list[dict], candidates: list[tuple[str, str]], limit: int = 1000) -> list[dict]:
    """Lightweight semantic-ish check only over preselected candidates; no model/API."""
    if len(candidates) > limit:
        raise ValueError(f"semantic candidate count {len(candidates)} exceeds bound {limit}")
    token_map = {row["document_id"]: Counter(tokens(row["text"])) for row in documents}
    n_docs = max(len(token_map), 1)
    df = Counter(term for bag in token_map.values() for term in bag)
    idf = {term: math.log((1 + n_docs) / (1 + count)) + 1 for term, count in df.items()}

    def vector(key: str) -> dict[str, float]:
        return {term: count * idf[term] for term, count in token_map[key].items()}

    output = []
    for left, right in candidates:
        a, b = vector(left), vector(right)
        dot = sum(value * b.get(term, 0.0) for term, value in a.items())
        norm = math.sqrt(sum(v * v for v in a.values()) * sum(v * v for v in b.values()))
        output.append({"left": left, "right": right, "tfidf_cosine": dot / norm if norm else 0.0})
    return output


def template_signature(text: str) -> str:
    value, _ = anonymize_pii(normalize_text(text).casefold())
    value = re.sub(r"\b\d+(?:[.,]\d+)?\b", "#", value)
    value = re.sub(r"\[[^]]+\]", "[slot]", value)
    return sha256_bytes(" ".join(value.split()).encode())


def normalize_taxonomy(terms: Iterable[str], concepts: list[dict]) -> dict:
    """Exact multilingual alias normalization; unresolved terms remain explicit."""
    index: dict[str, set[str]] = defaultdict(set)
    metadata = {}
    for concept in concepts:
        concept_id = concept["concept_id"]
        metadata[concept_id] = {key: concept.get(key) for key in ("preferred_label", "source_id", "source_revision")}
        for label in [concept.get("preferred_label", ""), *concept.get("aliases", [])]:
            normalized = normalize_text(str(label)).casefold()
            if normalized:
                index[normalized].add(concept_id)
    resolved, ambiguous, unresolved = [], [], []
    for term in terms:
        normalized = normalize_text(str(term)).casefold()
        matches = sorted(index.get(normalized, set()))
        if len(matches) == 1:
            resolved.append({"term": term, "concept_id": matches[0], **metadata[matches[0]]})
        elif matches:
            ambiguous.append({"term": term, "candidate_concept_ids": matches})
        else:
            unresolved.append(term)
    return {"resolved": resolved, "ambiguous": ambiguous, "unresolved": unresolved}


class UnionFind:
    def __init__(self, values: Iterable[str]):
        self.parent = {value: value for value in values}

    def find(self, value: str) -> str:
        while self.parent[value] != value:
            self.parent[value] = self.parent[self.parent[value]]
            value = self.parent[value]
        return value

    def union(self, left: str, right: str) -> None:
        a, b = self.find(left), self.find(right)
        if a != b:
            self.parent[max(a, b)] = min(a, b)


def component_split(documents: list[dict], links: list[tuple[str, str]], seed: int = 20261214) -> dict[str, str]:
    ids = [row["document_id"] for row in documents]
    uf = UnionFind(ids)
    for left, right in links:
        uf.union(left, right)
    members: dict[str, list[str]] = defaultdict(list)
    for value in ids:
        members[uf.find(value)].append(value)
    assignment: dict[str, str] = {}
    for component, values in sorted(members.items()):
        bucket = int(sha256_bytes(f"{seed}\0{component}".encode())[:8], 16) % 100
        split = "train" if bucket < 80 else "validation" if bucket < 90 else "test"
        for value in values:
            assignment[value] = split
    return assignment


def validate_document(row: dict) -> list[str]:
    failures = []
    required = ("document_id", "entity_type", "source_id", "source_revision", "text", "language", "review_status")
    for field in required:
        if not isinstance(row.get(field), str) or not row[field].strip():
            failures.append(f"missing_or_invalid:{field}")
    if row.get("entity_type") not in {"cv", "jd"}:
        failures.append("invalid:entity_type")
    if row.get("review_status") not in {"PENDING", "APPROVED", "QUARANTINED"}:
        failures.append("invalid:review_status")
    if row.get("text") and row["text"] != normalize_text(row["text"]):
        failures.append("text_not_normalized")
    return failures


@dataclass(frozen=True)
class ResourceSnapshot:
    elapsed_seconds: float
    max_rss_kib: int
