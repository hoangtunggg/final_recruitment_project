"""Bounded archive verification and taxonomy/source metadata extraction for Dataset V3."""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import resource
import time
import zipfile
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath

from dataset_v3_core import normalize_text, sha256_file


def atomic_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def verify_zip(path: Path, expected_sha256: str) -> zipfile.ZipFile:
    actual = sha256_file(path)
    if actual != expected_sha256:
        raise SystemExit(f"archive checksum mismatch: {actual}")
    archive = zipfile.ZipFile(path)
    seen = set()
    for name in archive.namelist():
        member = PurePosixPath(name)
        if member.is_absolute() or ".." in member.parts or name in seen:
            archive.close()
            raise SystemExit(f"unsafe or duplicate ZIP member: {name}")
        seen.add(name)
    corrupt = archive.testzip()
    if corrupt:
        archive.close()
        raise SystemExit(f"corrupt ZIP member: {corrupt}")
    return archive


def text_reader(archive: zipfile.ZipFile, member: str):
    return io.TextIOWrapper(archive.open(member), encoding="utf-8-sig", newline="")


def talent(args) -> None:
    started = time.monotonic()
    with verify_zip(args.archive, args.expected_sha256) as archive:
        names = set(archive.namelist())
        languages = {}
        for language in ("en", "es"):
            prefix = f"TaskA/development/{language}/"
            queries = [name for name in names if name.startswith(prefix + "queries/") and name != prefix + "queries/"]
            corpus = [name for name in names if name.startswith(prefix + "corpus/") and name != prefix + "corpus/"]
            qrels_name = prefix + "qrels.tsv"
            if qrels_name not in names:
                raise SystemExit(f"missing {qrels_name}")
            labels, groups, rows = Counter(), Counter(), 0
            with text_reader(archive, qrels_name) as handle:
                for record in csv.reader(handle, delimiter="\t"):
                    if len(record) != 4:
                        raise SystemExit(f"invalid qrels record in {qrels_name}")
                    groups[record[0]] += 1; labels[record[3]] += 1; rows += 1
            test_prefix = f"TaskA/test/{language}/"
            test_queries = sum(name.startswith(test_prefix + "queries/") and name != test_prefix + "queries/" for name in names)
            test_corpus = sum(name.startswith(test_prefix + "corpus/") and name != test_prefix + "corpus/" for name in names)
            languages[language] = {"development_queries": len(queries), "development_corpus": len(corpus),
                "development_qrels": rows, "qrel_labels": dict(labels), "qrel_groups": len(groups),
                "qrels_per_group_min": min(groups.values()), "qrels_per_group_max": max(groups.values()),
                "test_queries_listed_only": test_queries, "test_corpus_listed_only": test_corpus}
    atomic_json(args.output, {"source_id": "talentclef_2026_task_a", "version": "0.3.0",
        "doi": "10.5281/zenodo.19652670", "license": "CC-BY-4.0", "archive_bytes": args.archive.stat().st_size,
        "archive_sha256": args.expected_sha256, "development": languages,
        "limitations": ["Documents are synthetic from real structured data, not real candidate CVs.",
                        "Published qrels contain positive judgments only; unjudged pairs are not human negatives.",
                        "English and Spanish are parallel versions and must share identity/template components."],
        "test_examples_parsed_or_inspected": False,
        "archive_crc_verified_including_test_members": True,
        "elapsed_seconds": round(time.monotonic() - started, 6),
        "max_rss_kib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss})


def onet(args) -> None:
    started = time.monotonic()
    with verify_zip(args.archive, args.expected_sha256) as archive:
        required = {name: f"db_31_0_csv/{name}.csv" for name in
                    ("occupation_data", "job_titles", "essential_skills", "transferable_skills")}
        missing = [name for name in required.values() if name not in archive.namelist()]
        if missing:
            raise SystemExit(f"missing O*NET files: {missing}")
        occupations = {}
        with text_reader(archive, required["occupation_data"]) as handle:
            for row in csv.DictReader(handle):
                code = row["O*NET-SOC Code"]
                occupations[code] = {"concept_id": f"onet:occupation:{code}", "concept_type": "occupation",
                    "preferred_label": normalize_text(row["Title"]), "aliases": set(),
                    "source_id": "onet_31_0", "source_revision": "31.0"}
        title_rows = 0
        with text_reader(archive, required["job_titles"]) as handle:
            for row in csv.DictReader(handle):
                title_rows += 1
                if row["O*NET-SOC Code"] in occupations:
                    alias = normalize_text(row["Job Title"])
                    if alias and alias != occupations[row["O*NET-SOC Code"]]["preferred_label"]:
                        occupations[row["O*NET-SOC Code"]]["aliases"].add(alias)
        skills = {}
        skill_rows = Counter()
        for kind in ("essential_skills", "transferable_skills"):
            with text_reader(archive, required[kind]) as handle:
                for row in csv.DictReader(handle):
                    skill_rows[kind] += 1
                    element = row["Element ID"]
                    key = f"onet:skill:{element}"
                    skills.setdefault(key, {"concept_id": key, "concept_type": "skill",
                        "preferred_label": normalize_text(row["Element Name"]), "aliases": [],
                        "source_id": "onet_31_0", "source_revision": "31.0"})
        args.mapping.parent.mkdir(parents=True, exist_ok=True)
        temporary = args.mapping.with_suffix(".tmp")
        with temporary.open("w", encoding="utf-8") as handle:
            for row in sorted(occupations.values(), key=lambda item: item["concept_id"]):
                row["aliases"] = sorted(row["aliases"])
                handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
            for row in sorted(skills.values(), key=lambda item: item["concept_id"]):
                handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
        os.replace(temporary, args.mapping)
    atomic_json(args.output, {"source_id": "onet_31_0", "version": "31.0", "license": "CC-BY-4.0",
        "archive_bytes": args.archive.stat().st_size, "archive_sha256": args.expected_sha256,
        "occupation_concepts": len(occupations), "job_title_rows": title_rows, "skill_concepts": len(skills),
        "skill_rating_rows": dict(skill_rows), "mapping_records": len(occupations) + len(skills),
        "mapping_sha256": sha256_file(args.mapping), "normalization": "Unicode NFC; exact multilingual aliases only",
        "elapsed_seconds": round(time.monotonic() - started, 6),
        "max_rss_kib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss})


def main() -> None:
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    talent_parser = commands.add_parser("talentclef")
    talent_parser.add_argument("--archive", type=Path, required=True); talent_parser.add_argument("--expected-sha256", required=True)
    talent_parser.add_argument("--output", type=Path, required=True); talent_parser.set_defaults(run=talent)
    onet_parser = commands.add_parser("onet")
    onet_parser.add_argument("--archive", type=Path, required=True); onet_parser.add_argument("--expected-sha256", required=True)
    onet_parser.add_argument("--mapping", type=Path, required=True); onet_parser.add_argument("--output", type=Path, required=True)
    onet_parser.set_defaults(run=onet)
    args = parser.parse_args(); args.run(args)


if __name__ == "__main__":
    main()
