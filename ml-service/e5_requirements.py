"""Requirement-level retrieval using the same reviewed E5 encoder.

The semantic score retrieves evidence; deterministic checks remain responsible
for claims such as satisfaction, contradiction, experience, and seniority.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import asdict, dataclass
from typing import Callable

import numpy as np

from e5_model import E5Embedder, normalize_text


REQUIREMENT_VERSION = "atomic-requirement-evidence-v1"
SECTION_HEADER = re.compile(
    r"(?i)^(summary|profile|skills?|experience|employment|education|projects?|"
    r"certifications?|achievements?|kỹ năng|kinh nghiệm|học vấn|dự án|chứng chỉ|thành tích)\s*:?$"
)
REQUIRED_LINE = re.compile(r"(?im)^\s*(?:required|must have|bắt buộc|yêu cầu)\s*:\s*(.+)$")
PREFERRED = re.compile(r"(?i)\b(preferred|nice to have|ưu tiên|khuyến khích)\b")
SPLIT_ATOMIC = re.compile(r"\s*(?:,|;|\n|\s+and\s+|\s+và\s+)\s*")


@dataclass(frozen=True)
class EvidenceChunk:
    text: str
    start: int
    end: int
    section: str
    content_hash: str


def _unique(values: list[str], limit: int = 30) -> list[str]:
    result, seen = [], set()
    for value in values:
        value = re.sub(r"^[\s\-•*\d.)]+|[.\s]+$", "", normalize_text(value))
        key = value.casefold()
        if value and key not in seen:
            seen.add(key); result.append(value)
        if len(result) >= limit:
            break
    return result


def extract_atomic_requirements(jd: str | dict) -> list[dict]:
    """Extract only explicit requirements; never infer preferred status."""
    if isinstance(jd, dict):
        text = "\n".join(str(jd.get(key) or "") for key in
                         ("requirements", "education", "experience", "certifications"))
        skills = [part.strip() for part in str(jd.get("skills") or "").split(",") if part.strip()]
    else:
        text, skills = normalize_text(jd), []
    values: list[tuple[str, str, str]] = []
    for match in REQUIRED_LINE.finditer(text):
        for item in SPLIT_ATOMIC.split(match.group(1)):
            values.append((item, "skill", "preferred" if PREFERRED.search(item) else "required"))
    if isinstance(jd, dict):
        requirement_text = str(jd.get("requirements") or "")
        for skill in skills:
            mentions = [line for line in requirement_text.splitlines() if re.search(
                r"(?<!\w)" + re.escape(skill) + r"(?!\w)", line, re.I)]
            if mentions:
                values.append((skill, "skill", "preferred" if any(PREFERRED.search(x) for x in mentions) else "required"))
        for kind, key in (("education", "education"), ("seniority", "experience"),
                          ("certification", "certifications")):
            value = str(jd.get(key) or "").strip()
            if value:
                values.append((value, kind, "required"))
    # Explicit year constraints in prose are atomic requirements and preserve the operator.
    for match in re.finditer(r"(?i)(?:(?:minimum|at least|ít nhất|từ)\s*)?\d{1,2}\s*(?:years?|năm)(?:\s+[^,;.\n]{0,50})?", text):
        values.append((match.group(0), "experience", "required"))
    output, seen = [], set()
    for value, kind, importance in values:
        candidates = _unique([PREFERRED.sub("", value)])
        cleaned = candidates[0] if candidates else ""
        key = cleaned.casefold()
        if cleaned and key not in seen:
            seen.add(key)
            output.append({"text": cleaned, "kind": kind, "importance": importance,
                           "logic": "or" if re.search(r"(?i)\b(?:or|hoặc)\b", cleaned) else "and"})
    return output[:30]


def extract_evidence_chunks(cv: str, max_chunks: int = 96) -> list[EvidenceChunk]:
    """Keep offsets and section context; merge continuation lines with their heading."""
    # Keep source characters unchanged so offsets address the original document.
    cv = str(cv or "")
    chunks: list[EvidenceChunk] = []
    section = "unknown"
    offset = 0
    for raw in cv.splitlines(keepends=True):
        line = raw.strip()
        start = offset + len(raw) - len(raw.lstrip())
        offset += len(raw)
        if not line:
            continue
        if SECTION_HEADER.match(line):
            section = line.rstrip(":").casefold()
            continue
        # Sentence boundaries limit generic paragraphs while preserving line context.
        cursor = 0
        for sentence in re.split(r"(?<=[.!?])\s+", line):
            local = line.find(sentence, cursor); cursor = local + len(sentence)
            if len(sentence) < 2:
                continue
            absolute = start + max(local, 0)
            digest = hashlib.sha256(sentence.encode("utf-8")).hexdigest()
            chunks.append(EvidenceChunk(sentence[:1200], absolute, absolute + len(sentence), section, digest))
            if len(chunks) >= max_chunks:
                return chunks
    return chunks


def _bounded_top_k(scores: np.ndarray, k: int) -> float:
    selected = np.sort(scores)[-max(1, min(k, 3, len(scores))):][::-1]
    weights = np.asarray([1.0, .35, .15][:len(selected)], dtype=np.float32)
    return float(np.dot(selected, weights) / weights.sum())


def requirement_match(
    embedder: E5Embedder,
    cv: str,
    jd: str | dict,
    validator: Callable[[str, str], dict] | None = None,
    top_k: int = 3,
) -> dict:
    requirements = extract_atomic_requirements(jd)
    evidence = extract_evidence_chunks(cv)
    if not requirements or not evidence:
        return {"version": REQUIREMENT_VERSION, "score": None, "coverage": 0.0,
                "requirements": [], "evidenceChunks": len(evidence), "omitted": not bool(evidence)}
    query_vectors = embedder.encode_texts(["query: " + normalize_text(item["text"]) for item in requirements])
    passage_vectors = embedder.encode_texts(["passage: " + normalize_text(item.text) for item in evidence])
    similarities = query_vectors @ passage_vectors.T
    results, aggregate, aggregate_weights = [], [], []
    for index, requirement in enumerate(requirements):
        order = np.argsort(similarities[index])[::-1][:top_k]
        retrieved = [{**asdict(evidence[i]), "cosine": round(float(similarities[index, i]), 6)} for i in order]
        semantic = _bounded_top_k(similarities[index], top_k)
        validation = validator(cv, requirement["text"]) if validator and requirement["kind"] == "skill" else {
            "requirement": requirement["text"], "status": "unverified", "evidence": None
        }
        status = validation.get("status", "unverified")
        # Retrieval is a relevance signal, never sufficient evidence of satisfaction.
        adjusted = semantic
        if status == "contradicted": adjusted = 0.0
        elif status == "partial": adjusted *= .55
        elif status == "unverified": adjusted *= .35
        aggregate.append(max(0.0, min(1.0, adjusted)))
        aggregate_weights.append(.5 if requirement["importance"] == "preferred" else 1.0)
        results.append({**requirement, "status": status, "semanticScore": round(semantic, 6),
                        "adjustedScore": round(adjusted, 6), "validatedEvidence": validation.get("evidence"),
                        "topEvidence": retrieved})
    return {"version": REQUIREMENT_VERSION, "score": float(np.average(aggregate, weights=aggregate_weights)),
            "coverage": sum(item["status"] != "unverified" for item in results) / len(results),
            "requirements": results, "evidenceChunks": len(evidence), "omitted": len(evidence) >= 96}
