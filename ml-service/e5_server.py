"""Private E5 CV-JD inference preserving the established match response contract."""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException

import server as rules
from e5_model import (CHUNKING_VERSION, E5Embedder, MODEL_REVISION, MODEL_SHA256,
                      PREPROCESSING_VERSION)
from e5_requirements import REQUIREMENT_VERSION, requirement_match
from e5_constraints import CONSTRAINT_VERSION, constraint_evidence


ARTIFACTS = Path(os.getenv("MATCHER_ARTIFACTS", "/app/artifacts-e5"))
MODEL_DIR = Path(os.getenv("E5_MODEL_DIR", str(ARTIFACTS / "model")))
CALIBRATION_PATH = ARTIFACTS / "calibration.json"
QUALITY_PATH = ARTIFACTS / "final_quality.json"
SCORING_VERSION = "requirement-evidence-v1+constraint-v3+hard-cap-v1"
LOCK = threading.BoundedSemaphore(int(os.getenv("MATCHER_INFERENCE_SLOTS", "1")))
QUEUE = threading.BoundedSemaphore(int(os.getenv("MATCHER_MAX_IN_FLIGHT", "4")))
QUEUE_WAIT_SECONDS = float(os.getenv("MATCHER_QUEUE_WAIT_SECONDS", "2"))
MODEL = None
CALIBRATION = {}


def quality_passed() -> bool:
    try:
        quality = json.loads(QUALITY_PATH.read_text(encoding="utf-8"))
        return bool(quality.get("quality_gate_passed"))
    except (OSError, ValueError):
        return False


if MODEL_DIR.is_dir() and CALIBRATION_PATH.is_file():
    CALIBRATION = json.loads(CALIBRATION_PATH.read_text(encoding="utf-8"))
    MODEL = E5Embedder(MODEL_DIR, threads=int(os.getenv("E5_TORCH_THREADS", "2")))


def job_text(jd: dict) -> str:
    return "\n".join(str(jd.get(key) or "") for key in (
        "title", "description", "requirements", "responsibilities", "education", "experience", "skills"
    ))


def encode_document(text: str, kind: str):
    if MODEL is None:
        raise RuntimeError("E5 model is not loaded")
    return MODEL.encode_document(text, kind, max_chunks=4 if kind == "query" else 3)


def encode_texts(texts: list[str]):
    if MODEL is None:
        raise RuntimeError("E5 model is not loaded")
    if not QUEUE.acquire(blocking=False):
        raise HTTPException(429, "Inference queue is full; retry later")
    acquired = False
    try:
        acquired = LOCK.acquire(timeout=QUEUE_WAIT_SECONDS)
        if not acquired:
            raise HTTPException(429, "Inference wait limit reached; retry later")
        return MODEL.encode_texts(texts)
    finally:
        if acquired: LOCK.release()
        QUEUE.release()


def semantic_index(cosine: float) -> float:
    """Dev-calibrated display index; deliberately not a probability."""
    threshold = float(CALIBRATION.get("neural_threshold", .85))
    if cosine >= threshold:
        return .5 + .5 * (cosine - threshold) / max(1e-9, 1 - threshold)
    return .5 * cosine / max(threshold, 1e-9)


def analyze(cv: str, jd: dict):
    if MODEL is None:
        raise HTTPException(503, "Validated local artifacts unavailable")
    if not QUEUE.acquire(blocking=False):
        raise HTTPException(429, "Inference queue is full; retry later")
    acquired = False
    try:
        acquired = LOCK.acquire(timeout=QUEUE_WAIT_SECONDS)
        if not acquired:
            raise HTTPException(429, "Inference wait limit reached; retry later")
        neural, coverage = MODEL.similarity(cv, job_text(jd))
        requirement_result = requirement_match(MODEL, cv, jd, rules.skill_evidence)
        constraint_result = constraint_evidence(cv, jd)
    finally:
        if acquired: LOCK.release()
        QUEUE.release()
    required, preferred, unspecified = rules.classify_skills(jd)
    required_evidence = [rules.skill_evidence(cv, item) for item in required]
    preferred_evidence = [rules.skill_evidence(cv, item) for item in preferred]
    unspecified_evidence = [rules.skill_evidence(cv, item) for item in unspecified]
    matched = sum(item["status"] == "matched" for item in required_evidence)
    contradicted = sum(item["status"] == "contradicted" for item in required_evidence)
    rule = matched / len(required) if required else None
    requirement_score = requirement_result["score"]
    weights = CALIBRATION.get("component_weights") or {
        "global": float(CALIBRATION.get("hybrid_neural_weight", .7)),
        "requirement": 0.0,
        "rule": 1.0 - float(CALIBRATION.get("hybrid_neural_weight", .7)),
        "constraint": 0.0,
    }
    components = [(neural, float(weights.get("global", 0.0)))]
    if requirement_score is not None:
        components.append((requirement_score, float(weights.get("requirement", 0.0))))
    if rule is not None:
        components.append((rule, float(weights.get("rule", 0.0))))
    if constraint_result["score"] is not None:
        components.append((constraint_result["score"], float(weights.get("constraint", 0.0))))
    total_weight = sum(weight for _, weight in components)
    hybrid = sum(value * weight for value, weight in components) / total_weight if total_weight else neural
    if contradicted:
        hybrid = min(hybrid, float(CALIBRATION.get("contradiction_cap", .49)))
    if constraint_result["mandatoryUnmet"] and "mandatory_constraint_cap" in CALIBRATION:
        hybrid = min(hybrid, float(CALIBRATION["mandatory_constraint_cap"]))
    if constraint_result["hardContradiction"] and "hard_constraint_cap" in CALIBRATION:
        hybrid = min(hybrid, float(CALIBRATION["hard_constraint_cap"]))
    return {
        "version": os.getenv("CVJD_MODEL_VERSION", "multilingual-e5-small-experimental"),
        "overallScore": round(100 * max(0.0, min(1.0, hybrid)), 1),
        "componentScores": {
            "neuralRelevance": round(100 * semantic_index(neural), 1),
            "neuralCosine": round(neural, 6),
            "requirementRelevance": round(requirement_score * 100, 1) if requirement_score is not None else None,
            "seniorityExperience": round(constraint_result["score"] * 100, 1) if constraint_result["score"] is not None else None,
            "requiredSkills": round(rule * 100, 1) if rule is not None else None,
        },
        "requirementAnalysis": requirement_result,
        "constraintAnalysis": constraint_result,
        "required": required_evidence, "preferred": preferred_evidence, "unspecified": unspecified_evidence,
        "experience": rules.experience_evidence(cv, jd), "education": rules.education_evidence(cv, jd),
        "seniority": rules.seniority_evidence(cv, jd), "project": rules.project_evidence(cv, jd),
        "documentCoverage": coverage, "contradictionOverride": contradicted > 0,
        "strengths": [f'CV mentions {item["requirement"]}: {item["evidence"]}' for item in required_evidence if item["status"] == "matched"],
        "gaps": [f'No CV evidence verified for {item["requirement"]}' for item in required_evidence if item["status"] == "unverified"],
        "confirmedGaps": [f'CV explicitly contradicts {item["requirement"]}' for item in required_evidence if item["status"] == "contradicted"],
        "unverifiedRequirements": [item["requirement"] for item in required_evidence if item["status"] == "unverified"],
        "recommendations": [f'If you have experience with {item["requirement"]}, add a specific example to your CV.' for item in required_evidence if item["status"] == "unverified"],
        "scoringMetadata": {"preprocessing": PREPROCESSING_VERSION, "chunking": CHUNKING_VERSION,
                            "requirementMatching": REQUIREMENT_VERSION,
                            "constraintMatching": CONSTRAINT_VERSION,
                            "scoringVersion": SCORING_VERSION,
                            "formula": "alpha*global + beta*requirement + gamma*rule",
                            "weights": weights},
        "limitations": [
            "Synthetic-label experimental model; score is not a hiring probability.",
            "Raw cosine is reported separately and is not interpreted as a percentage.",
            "Missing evidence is unverified, not confirmed absence.",
        ],
    }


app = FastAPI(title="Private E5 CV-JD inference", docs_url=None, redoc_url=None)
MatchInput = rules.MatchInput
extract = rules.extract


@app.get("/health")
def health():
    return {"status": "up", "modelLoaded": MODEL is not None, "qualityGatePassed": quality_passed()}


@app.get("/ready")
def ready():
    if MODEL is None or not quality_passed():
        raise HTTPException(503, "Validated local artifacts unavailable")
    return {"status": "ready"}


@app.post("/match")
def match(payload: MatchInput):
    if MODEL is None or not quality_passed():
        raise HTTPException(503, "Validated local artifacts unavailable")
    try:
        import base64
        cv = extract(base64.b64decode(payload.file_base64, validate=True), payload.file_type)
        return analyze(cv, payload.jd)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
