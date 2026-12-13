"""Deterministic seniority and relevant-experience evidence for E5 scoring.

The module never promotes a candidate from years or title alone. It combines an
explicit level, occupation relationship, relevant duration, and responsibility
evidence while preserving unknown states.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, asdict


CONSTRAINT_VERSION = "occupation-seniority-experience-v3"
LEVELS = {
    "intern": 0, "internship": 0, "thực tập": 0,
    "entry": 1, "entry level": 1, "junior": 1, "fresher": 1, "mới vào nghề": 1,
    "mid": 2, "mid level": 2, "middle": 2, "chuyên viên": 2,
    "senior": 3, "senior level": 3, "cao cấp": 3,
    "lead": 4, "team lead": 4, "trưởng nhóm": 4,
    "manager": 5, "head": 5, "quản lý": 5, "trưởng phòng": 5,
    "director": 6, "giám đốc": 6,
}
ROLE_FAMILIES = {
    "software": ("software engineer", "backend engineer", "frontend engineer", "full stack engineer",
                 "developer", "kỹ sư phần mềm", "lập trình viên"),
    "data": ("data analyst", "bi analyst", "business intelligence analyst", "data scientist",
             "chuyên viên dữ liệu", "phân tích dữ liệu"),
    "project": ("project manager", "program manager", "program coordinator", "quản lý dự án"),
    "product": ("product manager", "associate product manager", "technical product manager", "quản lý sản phẩm"),
    "support": ("customer support specialist", "technical support specialist", "customer service", "chăm sóc khách hàng"),
    "finance": ("financial analyst", "fp&a analyst", "accountant", "kế toán", "phân tích tài chính"),
    "marketing": ("content marketer", "performance marketer", "digital marketer", "marketing manager", "tiếp thị"),
    "sales": ("sales representative", "business development manager", "account executive", "kinh doanh"),
    "operations": ("operations manager", "operation specialist", "vận hành"),
}
LEVEL_RE = re.compile(r"(?i)\b(" + "|".join(sorted(map(re.escape, LEVELS), key=len, reverse=True)) + r")\b")
YEARS_RE = re.compile(r"(?i)(\d{1,2}(?:\.\d)?)\s*(?:years?|yrs?|năm)")
PERIOD_RE = re.compile(r"(?i)\b((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2}|present|current|nay)\b")
RESPONSIBILITY_RE = re.compile(r"(?i)\b(delivered|implemented|designed|built|owned|managed|led|coordinated|"
                               r"chịu trách nhiệm|triển khai|xây dựng|quản lý|dẫn dắt|điều phối)\b")
LEADERSHIP_RE = re.compile(r"(?i)\b(led|managed|mentored|supervised|hired|team lead|people manager|"
                           r"dẫn dắt|quản lý đội|hướng dẫn|giám sát|tuyển dụng|trưởng nhóm)\b")
EXPERIENCE_LIMITATION_RE = re.compile(
    r"(?i)\b(?:entry[- ]level exposure only|"
    r"no (?:professional|production|commercial|hands[- ]on) experience|"
    r"without (?:professional|production|commercial|hands[- ]on) experience|"
    r"không có kinh nghiệm (?:thực tế|chuyên môn|làm việc))\b"
)


def _lines(text: str) -> list[str]:
    return [line.strip() for line in str(text or "").splitlines() if line.strip()]


def normalize_level(text: str) -> tuple[str | None, int | None]:
    match = LEVEL_RE.search(str(text or ""))
    if not match:
        return None, None
    raw = match.group(1).casefold()
    return raw, LEVELS[raw]


def normalize_role(title: str) -> tuple[str, str | None]:
    value = re.sub(r"[^\w+#.& ]+", " ", str(title or "").casefold())
    value = re.sub(r"\b(?:intern|entry|junior|mid(?:dle)?|senior|lead|manager|head|director|"
                   r"thực tập|cao cấp|trưởng nhóm|quản lý|giám đốc)\b", " ", value)
    value = re.sub(r"\s+", " ", value).strip()
    for family, aliases in ROLE_FAMILIES.items():
        if any(alias in value or value in alias for alias in aliases):
            return value, family
    return value, None


def role_similarity(candidate: str, required: str) -> float:
    candidate_norm, candidate_family = normalize_role(candidate)
    required_norm, required_family = normalize_role(required)
    if candidate_norm and candidate_norm == required_norm:
        return 1.0
    if candidate_family and candidate_family == required_family:
        return .8
    left, right = set(candidate_norm.split()), set(required_norm.split())
    return len(left & right) / max(1, len(left | right))


def _period_years(text: str) -> float | None:
    intervals = []
    for match in PERIOD_RE.finditer(text):
        start = int(match.group(1)) * 12
        end = (2026 if match.group(2).casefold() in {"present", "current", "nay"} else int(match.group(2))) * 12
        if end >= start:
            intervals.append((start, end))
    if not intervals:
        return None
    intervals.sort(); merged = []
    for start, end in intervals:
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return sum(end - start for start, end in merged) / 12


def stated_years(text: str) -> float | None:
    values = [float(match.group(1)) for match in YEARS_RE.finditer(text)]
    period_value = _period_years(text)
    if period_value is not None:
        values.append(period_value)
    return max(values) if values else None


def _jd_fields(jd: str | dict) -> tuple[str, str, str]:
    if isinstance(jd, dict):
        title = str(jd.get("title") or "")
        level = str(jd.get("experience") or "")
        text = "\n".join(str(jd.get(key) or "") for key in ("requirements", "responsibilities", "experience"))
        return title, level, text
    lines = _lines(jd)
    return (lines[0] if lines else "", lines[1] if len(lines) > 1 else "", str(jd))


def _cv_fields(cv: str) -> tuple[str, str, float | None]:
    lines = _lines(cv)
    role = lines[0] if lines else ""
    level = lines[1] if len(lines) > 1 else ""
    return role, level, stated_years(cv)


def constraint_evidence(cv: str, jd: str | dict) -> dict:
    required_role, required_level_text, jd_text = _jd_fields(jd)
    candidate_role, candidate_level_text, total_years = _cv_fields(cv)
    required_level, required_rank = normalize_level(required_level_text)
    candidate_level, candidate_rank = normalize_level(candidate_level_text)
    similarity = role_similarity(candidate_role, required_role)
    relevant_years = total_years if similarity >= .5 else None
    responsibilities = bool(RESPONSIBILITY_RE.search(cv))
    leadership = bool(LEADERSHIP_RE.search(cv))
    explicit_experience_limitation = bool(EXPERIENCE_LIMITATION_RE.search(cv))
    minimum_match = re.search(r"(?i)(?:minimum|at least|ít nhất|từ)\s*(\d{1,2}(?:\.\d)?)\s*(?:years?|năm)", jd_text)
    minimum_years = float(minimum_match.group(1)) if minimum_match else None
    constraints = []
    mandatory_unmet = False

    if required_rank is not None:
        if explicit_experience_limitation and similarity >= .5:
            status, score = "contradicted", 0.0
            mandatory_unmet = True
        elif candidate_rank is None or similarity < .5:
            status, score = "unverified", .5
        elif candidate_rank >= required_rank:
            if relevant_years == 0:
                status, score = "partial", .25
                # Zero years is not a confirmed failure for intern/entry/junior
                # roles unless a numeric minimum is explicit.
                mandatory_unmet = required_rank >= LEVELS["mid"]
            else:
                status, score = "matched", 1.0 if (responsibilities or relevant_years is not None) else .75
        else:
            expected = {2: 2, 3: 5, 4: 6, 5: 7, 6: 9}.get(required_rank, 0)
            if relevant_years is not None and relevant_years >= expected and responsibilities:
                status, score = "partial", .65
            elif relevant_years is None:
                status, score = "unverified", .5
            else:
                # A lower label/year count alone does not prove inability. Only
                # explicit zero relevant experience makes the structured level
                # constraint clearly unmet; other cases remain partial.
                status = "contradicted" if relevant_years == 0 else "partial"
                score = 0.0 if relevant_years == 0 else .35
                mandatory_unmet = relevant_years == 0
        constraints.append({"kind": "seniority", "mandatory": True, "status": status, "score": score,
                            "required": required_level, "observed": candidate_level,
                            "roleSimilarity": round(similarity, 3), "evidence": candidate_level_text or None})

    if minimum_years is not None:
        if relevant_years is None:
            status, score = "unverified", .5
        elif relevant_years >= minimum_years:
            status, score = "matched", 1.0
        else:
            status, score = "contradicted", max(0.0, relevant_years / max(minimum_years, 1))
            mandatory_unmet = True
        constraints.append({"kind": "relevant_experience", "mandatory": True, "status": status, "score": score,
                            "requiredYears": minimum_years, "relevantYears": relevant_years,
                            "totalYears": total_years, "roleSimilarity": round(similarity, 3)})

    leadership_required = bool(re.search(r"(?i)\b(lead|manage|supervise|mentor|dẫn dắt|quản lý|trưởng nhóm)\b", jd_text))
    if leadership_required:
        status = "matched" if leadership else "unverified"
        constraints.append({"kind": "leadership", "mandatory": False, "status": status,
                            "score": 1.0 if leadership else .5, "evidence": "explicit cue" if leadership else None})

    score = (sum(item["score"] * (1 if item["mandatory"] else .5) for item in constraints) /
             sum((1 if item["mandatory"] else .5) for item in constraints)) if constraints else None
    return {"version": CONSTRAINT_VERSION, "score": score, "mandatoryUnmet": mandatory_unmet,
            "hardContradiction": explicit_experience_limitation and required_rank is not None and similarity >= .5,
            "explicitExperienceLimitation": explicit_experience_limitation,
            "requiredRole": required_role, "candidateRole": candidate_role,
            "roleSimilarity": round(similarity, 3), "totalYears": total_years,
            "relevantYears": relevant_years, "responsibilityEvidence": responsibilities,
            "leadershipEvidence": leadership, "constraints": constraints}
