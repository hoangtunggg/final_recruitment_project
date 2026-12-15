"""Fail-closed CLI for approved Dataset V3 ingestion and quality analysis."""

from __future__ import annotations

import argparse
import json
import os
import resource
import time
from collections import Counter, defaultdict
from pathlib import Path

from dataset_v3_core import (
    anonymize_pii, bounded_tfidf_cosine, component_split, deterministic_id,
    near_duplicate_pairs, normalize_text, normalized_hash, scan_pii,
    sha256_bytes, sha256_file, template_signature, validate_document, normalize_taxonomy,
)

APPROVED_DATA_STATUSES = {"APPROVED_DATA", "APPROVED_PRIVATE_DATA"}
APPROVED_HUMAN_LABELS = {"HUMAN_ADJUDICATED", "HUMAN_DOUBLE_REVIEW_CONSENSUS"}


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def read_jsonl(path: Path):
    with path.open(encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, 1):
            if line.strip():
                try:
                    yield json.loads(line)
                except json.JSONDecodeError as error:
                    raise ValueError(f"{path}:{line_number}: invalid JSON") from error


def atomic_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def ingest(args) -> None:
    registry = read_json(args.registry)
    source = next((item for item in registry["sources"] if item["source_id"] == args.source_id), None)
    if not source or source["eligibility"] not in APPROVED_DATA_STATUSES:
        raise SystemExit(f"source {args.source_id!r} is not approved for CV/JD ingestion")
    if source["revision"] != args.revision:
        raise SystemExit("source revision does not match approved registry")
    actual_checksum = sha256_file(args.input)
    expected_checksum = source.get("approved_input_sha256")
    if not expected_checksum or expected_checksum != actual_checksum:
        raise SystemExit("input checksum is absent from or mismatches approved registry")
    pii_counts = Counter()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(".tmp")
    records = 0
    with temporary.open("w", encoding="utf-8") as handle:
        for raw in read_jsonl(args.input):
            external_id = str(raw.get("external_id", "")).strip()
            text = normalize_text(str(raw.get("text", "")))
            if not external_id or not text:
                temporary.unlink(missing_ok=True)
                raise SystemExit("every input record requires external_id and text")
            anonymized, counts = anonymize_pii(text)
            pii_counts.update(counts)
            row = {
                "document_id": deterministic_id(args.entity_type, args.source_id, args.revision, external_id),
                "entity_type": args.entity_type, "source_id": args.source_id, "source_revision": args.revision,
                "source_external_id_hash": sha256_bytes(external_id.encode()), "text": anonymized,
                "language": raw.get("language", "und"), "occupation_codes": raw.get("occupation_codes", []),
                "seniority": raw.get("seniority", "UNKNOWN"), "review_status": "PENDING",
                "content_sha256": normalized_hash(anonymized), "template_family": template_signature(anonymized),
            }
            failures = validate_document(row)
            if failures:
                temporary.unlink(missing_ok=True)
                raise SystemExit(f"invalid normalized record: {failures}")
            handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
            records += 1
    os.replace(temporary, args.output)
    atomic_json(args.output.with_suffix(".ingest-report.json"), {
        "source_id": args.source_id, "revision": args.revision, "input_sha256": actual_checksum,
        "records": records, "pii_redactions": dict(pii_counts), "output_sha256": sha256_file(args.output),
    })


def audit(args) -> None:
    started = time.monotonic()
    docs = list(read_jsonl(args.documents))
    failures = {row.get("document_id", f"row-{index}"): validate_document(row) for index, row in enumerate(docs)}
    failures = {key: value for key, value in failures.items() if value}
    if failures:
        raise SystemExit(f"schema validation failed for {len(failures)} documents")
    ids = [row["document_id"] for row in docs]
    if len(ids) != len(set(ids)):
        raise SystemExit("duplicate document_id")
    exact_groups: dict[str, list[str]] = defaultdict(list)
    template_groups: dict[str, list[str]] = defaultdict(list)
    for row in docs:
        exact_groups[normalized_hash(row["text"])].append(row["document_id"])
        template_groups[row.get("template_family") or template_signature(row["text"])].append(row["document_id"])
    near = near_duplicate_pairs(docs, threshold=args.jaccard_threshold, max_documents=args.max_documents)
    candidate_pairs = [(item["left"], item["right"]) for item in near]
    semantic = bounded_tfidf_cosine(docs, candidate_pairs, limit=args.max_semantic_pairs)
    links = []
    for groups in (exact_groups, template_groups):
        for values in groups.values():
            links.extend((values[0], other) for other in values[1:])
    links.extend(candidate_pairs)
    for identity_field in ("identity_key_hash", "source_document_id_hash"):
        identity_groups: dict[str, list[str]] = defaultdict(list)
        for row in docs:
            if row.get(identity_field):
                identity_groups[row[identity_field]].append(row["document_id"])
        for values in identity_groups.values():
            links.extend((values[0], other) for other in values[1:])
    split = component_split(docs, links, seed=args.seed)
    cross_split_links = [pair for pair in links if split[pair[0]] != split[pair[1]]]
    pii = {row["document_id"]: scan_pii(row["text"]) for row in docs}
    pii = {key: value for key, value in pii.items() if value}
    term_splits: dict[str, set[str]] = defaultdict(set)
    for row in docs:
        for term in set(row["text"].casefold().split()):
            if len(term) >= 3:
                term_splits[term].add(split[row["document_id"]])
    shared_terms = sorted((term for term, splits in term_splits.items() if len(splits) > 1), key=lambda term: (-len(term_splits[term]), term))
    report = {
        "schema_version": "dataset-v3-quality-v1", "documents": len(docs),
        "entity_types": dict(Counter(row["entity_type"] for row in docs)),
        "languages": dict(Counter(row["language"] for row in docs)),
        "review_status": dict(Counter(row["review_status"] for row in docs)),
        "unique_content": len(exact_groups), "exact_duplicate_clusters": sum(len(v) > 1 for v in exact_groups.values()),
        "template_family_clusters": sum(len(v) > 1 for v in template_groups.values()),
        "near_duplicate_pairs": len(near), "semantic_pairs_checked": len(semantic),
        "legitimate_shared_terminology": {"cross_split_term_count": len(shared_terms), "sample": shared_terms[:50], "not_counted_as_template_leakage": True},
        "split_counts": dict(Counter(split.values())), "cross_split_connected_links": len(cross_split_links),
        "pii_documents": len(pii), "pii_scan_pass": not pii, "dataset_approved": bool(docs) and all(row["review_status"] == "APPROVED" for row in docs) and not pii,
        "elapsed_seconds": round(time.monotonic() - started, 6),
        "max_rss_kib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
    }
    args.output.mkdir(parents=True, exist_ok=True)
    atomic_json(args.output / "quality-report.json", report)
    atomic_json(args.output / "near-duplicates.json", near)
    atomic_json(args.output / "bounded-semantic-checks.json", semantic)
    atomic_json(args.output / "split-assignment.json", split)
    atomic_json(args.output / "pii-scan.json", {"documents_with_findings": pii})


def taxonomy(args) -> None:
    concepts = list(read_jsonl(args.mapping))
    terms_payload = read_json(args.terms)
    if not isinstance(terms_payload, list):
        raise SystemExit("terms input must be a JSON list")
    result = normalize_taxonomy(terms_payload, concepts)
    result["mapping_sha256"] = sha256_bytes(args.mapping.read_bytes())
    result["terms_sha256"] = sha256_bytes(args.terms.read_bytes())
    atomic_json(args.output, result)


def manifest(args) -> None:
    excluded_parts = {"raw", "normalized", "quarantined", "approved", "private", "__pycache__"}
    files = []
    for path in sorted(args.root.rglob("*")):
        if not path.is_file() or path == args.output or any(part in excluded_parts for part in path.relative_to(args.root).parts):
            continue
        files.append({"path": str(path.relative_to(args.root)), "bytes": path.stat().st_size, "sha256": sha256_file(path)})
    for path in args.include:
        files.append({"path": str(path.resolve()), "bytes": path.stat().st_size, "sha256": sha256_file(path)})
    registry_path = args.root / "config" / "source-registry.json"
    atomic_json(args.output, {"schema_version": "dataset-v3-provenance-manifest-v1", "decision": "DATASET_BLOCKED",
        "approved_training_rows": 0, "human_reviewed_rows": 0,
        "source_registry_sha256": sha256_file(registry_path), "files": files})


def schedule(args) -> None:
    rows = list(read_jsonl(args.input))
    invalid = [row.get("id") for row in rows if row.get("review_status") != "APPROVED" or row.get("label_origin") not in APPROVED_HUMAN_LABELS]
    if invalid:
        raise SystemExit(f"refusing to schedule {len(invalid)} unapproved/non-human examples")
    tasks = defaultdict(list)
    for row in rows:
        tasks[row["task"]].append(row["id"])
    for values in tasks.values():
        values.sort(key=lambda value: sha256_bytes(f"{args.seed}\0{value}".encode()))
    if not tasks.get("document") or not tasks.get("requirement"):
        raise SystemExit("balanced schedule requires both document and requirement examples")
    cycle = 2 * max(len(tasks["document"]), len(tasks["requirement"]))
    output = []
    positions = Counter()
    for step in range(cycle):
        task = "document" if step % 2 == 0 else "requirement"
        values = tasks[task]
        index = positions[task] % len(values)
        output.append({"step": step, "task": task, "example_id": values[index], "task_cycle": positions[task] // len(values)})
        positions[task] += 1
    atomic_json(args.output, {"seed": args.seed, "cycle_steps": cycle, "full_requirement_coverage": len(set(x["example_id"] for x in output if x["task"] == "requirement")) == len(tasks["requirement"]), "schedule": output})


def build(args) -> None:
    """Build ranking groups and triplets only from adjudicated, approved pairs."""
    documents = {row["document_id"]: row for row in read_jsonl(args.documents)}
    pairs = list(read_jsonl(args.pairs))
    invalid = [row.get("pair_id") for row in pairs if row.get("review_status") != "APPROVED" or row.get("label_origin") not in APPROVED_HUMAN_LABELS]
    if invalid:
        raise SystemExit(f"refusing to build from {len(invalid)} non-approved/non-adjudicated pairs")
    groups: dict[str, list[dict]] = defaultdict(list)
    for row in pairs:
        if row.get("cv_id") not in documents or row.get("jd_id") not in documents:
            raise SystemExit(f"pair {row.get('pair_id')} references unknown document")
        expected_group = row["jd_id"]
        if row.get("group_id") != expected_group:
            raise SystemExit(f"pair {row.get('pair_id')} group_id must equal jd_id")
        groups[expected_group].append(row)
    incomplete = []
    document_triplets = []
    requirement_evidence: dict[tuple[str, str], list[tuple[dict, dict]]] = defaultdict(list)
    for jd_id, values in sorted(groups.items()):
        positives = [row for row in values if int(row["relevance_grade"]) >= 2]
        negatives = [row for row in values if int(row["relevance_grade"]) < 2]
        if len(positives) < 2 or not negatives:
            incomplete.append({"group_id": jd_id, "positives": len(positives), "negatives": len(negatives)})
            continue
        for positive in positives:
            for negative in negatives:
                triplet_id = "doc_" + sha256_bytes(f"{jd_id}\0{positive['cv_id']}\0{negative['cv_id']}".encode())[:24]
                document_triplets.append({"id": triplet_id, "source_group": jd_id, "task": "document",
                    "anchor_id": jd_id, "positive_id": positive["cv_id"], "negative_id": negative["cv_id"],
                    "positive_grade": positive["relevance_grade"], "negative_grade": negative["relevance_grade"],
                    "label_origin": positive["label_origin"], "review_status": "APPROVED"})
        for pair in values:
            for evidence in pair.get("requirement_evidence", []):
                requirement_id = str(evidence.get("requirement_id", ""))
                if requirement_id:
                    requirement_evidence[(jd_id, requirement_id)].append((pair, evidence))
    requirement_triplets = []
    for (jd_id, requirement_id), values in sorted(requirement_evidence.items()):
        positive = [item for item in values if item[1].get("status") == "MET" and item[1].get("evidence_text")]
        negative = [item for item in values if item[1].get("status") in {"PARTIAL", "NOT_MET"} and item[1].get("evidence_text")]
        for pos_pair, pos_ev in positive:
            for neg_pair, neg_ev in negative:
                triplet_id = "req_" + sha256_bytes(f"{jd_id}\0{requirement_id}\0{pos_pair['cv_id']}\0{neg_pair['cv_id']}".encode())[:24]
                requirement_triplets.append({"id": triplet_id, "source_group": jd_id, "task": "requirement",
                    "requirement_id": requirement_id, "positive_cv_id": pos_pair["cv_id"], "negative_cv_id": neg_pair["cv_id"],
                    "positive_evidence": pos_ev["evidence_text"], "negative_evidence": neg_ev["evidence_text"],
                    "negative_status": neg_ev["status"], "label_origin": pos_pair["label_origin"], "review_status": "APPROVED"})
    args.output.mkdir(parents=True, exist_ok=True)
    for name, rows in (("document-triplets.jsonl", document_triplets), ("requirement-triplets.jsonl", requirement_triplets)):
        path = args.output / name
        with path.open("w", encoding="utf-8") as handle:
            for row in rows:
                handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    atomic_json(args.output / "build-report.json", {"ranking_groups": len(groups), "complete_groups": len(groups) - len(incomplete),
        "incomplete_groups": incomplete, "document_triplets": len(document_triplets), "requirement_triplets": len(requirement_triplets),
        "approved": not incomplete and bool(document_triplets) and bool(requirement_triplets)})


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser()
    commands = root.add_subparsers(dest="command", required=True)
    ingest_parser = commands.add_parser("ingest")
    ingest_parser.add_argument("--registry", type=Path, required=True); ingest_parser.add_argument("--source-id", required=True)
    ingest_parser.add_argument("--revision", required=True); ingest_parser.add_argument("--entity-type", choices=("cv", "jd"), required=True)
    ingest_parser.add_argument("--input", type=Path, required=True); ingest_parser.add_argument("--output", type=Path, required=True)
    ingest_parser.set_defaults(run=ingest)
    audit_parser = commands.add_parser("audit")
    audit_parser.add_argument("--documents", type=Path, required=True); audit_parser.add_argument("--output", type=Path, required=True)
    audit_parser.add_argument("--jaccard-threshold", type=float, default=.80); audit_parser.add_argument("--max-documents", type=int, default=5000)
    audit_parser.add_argument("--max-semantic-pairs", type=int, default=1000); audit_parser.add_argument("--seed", type=int, default=20261214)
    audit_parser.set_defaults(run=audit)
    schedule_parser = commands.add_parser("schedule")
    schedule_parser.add_argument("--input", type=Path, required=True); schedule_parser.add_argument("--output", type=Path, required=True)
    schedule_parser.add_argument("--seed", type=int, default=42); schedule_parser.set_defaults(run=schedule)
    build_parser = commands.add_parser("build")
    build_parser.add_argument("--documents", type=Path, required=True); build_parser.add_argument("--pairs", type=Path, required=True)
    build_parser.add_argument("--output", type=Path, required=True); build_parser.set_defaults(run=build)
    taxonomy_parser = commands.add_parser("taxonomy")
    taxonomy_parser.add_argument("--terms", type=Path, required=True); taxonomy_parser.add_argument("--mapping", type=Path, required=True)
    taxonomy_parser.add_argument("--output", type=Path, required=True); taxonomy_parser.set_defaults(run=taxonomy)
    manifest_parser = commands.add_parser("manifest")
    manifest_parser.add_argument("--root", type=Path, required=True); manifest_parser.add_argument("--output", type=Path, required=True)
    manifest_parser.add_argument("--include", type=Path, nargs="*", default=[]); manifest_parser.set_defaults(run=manifest)
    return root


if __name__ == "__main__":
    args = parser().parse_args(); args.run(args)
