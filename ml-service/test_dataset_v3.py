import csv
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace

from dataset_v3_annotations import import_labels, validate_rows, weighted_cohen_kappa
from dataset_v3_core import (
    anonymize_pii, component_split, deterministic_id, near_duplicate_pairs,
    normalize_text, normalize_taxonomy, scan_pii, sha256_bytes, sha256_file, template_signature, validate_document,
)
from dataset_v3_pipeline import build, ingest, schedule
from dataset_v3_acquisition import verify_zip


class DatasetV3Tests(unittest.TestCase):
    def test_unicode_normalization_and_deterministic_id(self):
        self.assertEqual(normalize_text("Vie\u0323\u0302t  Nam\r\n"), "Việt Nam")
        self.assertEqual(deterministic_id("cv", "s", "r", "1"), deterministic_id("cv", "s", "r", "1"))

    def test_streaming_file_checksum(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "sample"
            path.write_bytes(b"abc" * 1000)
            self.assertEqual(sha256_file(path, chunk_size=7), sha256_bytes(b"abc" * 1000))

    def test_archive_verification_rejects_path_traversal(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "unsafe.zip"
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr("../escape", "x")
            with self.assertRaises(SystemExit):
                verify_zip(path, sha256_file(path))

    def test_streaming_ingest_writes_atomic_normalized_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); source = root / "source.jsonl"; registry = root / "registry.json"; output = root / "out.jsonl"
            source.write_text(json.dumps({"external_id": "1", "text": "Liên hệ a@b.com\nSQL", "language": "vi"}) + "\n", encoding="utf-8")
            registry.write_text(json.dumps({"sources": [{"source_id": "approved", "eligibility": "APPROVED_PRIVATE_DATA",
                "revision": "r1", "approved_input_sha256": sha256_file(source)}]}), encoding="utf-8")
            ingest(SimpleNamespace(registry=registry, source_id="approved", revision="r1", entity_type="cv", input=source, output=output))
            row = json.loads(output.read_text())
            self.assertEqual(row["review_status"], "PENDING")
            self.assertIn("[REDACTED_EMAIL]", row["text"])
            self.assertEqual(json.loads(output.with_suffix(".ingest-report.json").read_text())["records"], 1)

    def test_pii_redaction(self):
        text = "Liên hệ test@example.com hoặc +84 912 345 678"
        self.assertEqual(set(scan_pii(text)), {"email", "phone"})
        cleaned, counts = anonymize_pii(text)
        self.assertFalse(scan_pii(cleaned)); self.assertEqual(counts, {"email": 1, "phone": 1})

    def test_document_validation(self):
        row = {"document_id": "cv_1", "entity_type": "cv", "source_id": "x", "source_revision": "1",
               "text": "Kỹ sư dữ liệu", "language": "vi", "review_status": "PENDING"}
        self.assertEqual(validate_document(row), [])

    def test_near_duplicates_and_component_split(self):
        docs = [
            {"document_id": "a", "text": "python sql airflow dữ liệu cloud"},
            {"document_id": "b", "text": "python sql airflow dữ liệu cloud aws"},
            {"document_id": "c", "text": "sales retail customer"},
        ]
        pairs = near_duplicate_pairs(docs, threshold=.7)
        self.assertEqual([(x["left"], x["right"]) for x in pairs], [("a", "b")])
        split = component_split(docs, [("a", "b")])
        self.assertEqual(split["a"], split["b"])

    def test_template_signature(self):
        self.assertEqual(template_signature("Cần 3 năm, a@b.com"), template_signature("Cần 8 năm, x@y.com"))

    def test_weighted_kappa(self):
        self.assertEqual(weighted_cohen_kappa([0, 1, 2, 3], [0, 1, 2, 3]), 1.0)
        self.assertIsNone(weighted_cohen_kappa([], []))

    def test_taxonomy_normalization_preserves_unknowns(self):
        concepts = [{"concept_id": "s1", "preferred_label": "structured query language", "aliases": ["SQL"],
                     "source_id": "fixture", "source_revision": "1"}]
        result = normalize_taxonomy(["sql", "Airflow"], concepts)
        self.assertEqual(result["resolved"][0]["concept_id"], "s1")
        self.assertEqual(result["unresolved"], ["Airflow"])

    def test_annotation_validation_and_blinding(self):
        base = {"pair_id": "p1", "group_id": "jd1", "cv_id": "cv1", "jd_id": "jd1", "relevance_grade": "2", "mandatory_status": "PARTIAL",
                "seniority_status": "MET", "evidence_spans_json": "[]", "requirement_evidence_json": "[]", "uncertainty": "false",
                "insufficient_evidence": "false", "review_status": "COMPLETED"}
        rows = [{**base, "reviewer_id": "r1"}, {**base, "reviewer_id": "r2"}]
        failures, report = validate_rows(rows)
        self.assertEqual(failures, []); self.assertEqual(report["quadratic_weighted_cohen_kappa"], 1.0)
        rows[0]["model_score"] = "0.9"
        self.assertTrue(any("forbidden" in failure for failure in validate_rows(rows)[0]))

    def test_consensus_import_and_conflict_requires_adjudication(self):
        base = {"pair_id": "p1", "group_id": "jd1", "cv_id": "cv1", "jd_id": "jd1",
                "mandatory_status": "MET", "seniority_status": "MET", "evidence_spans_json": "[]", "requirement_evidence_json": "[]",
                "uncertainty": "false", "insufficient_evidence": "false", "review_status": "COMPLETED"}
        rows = [{**base, "reviewer_id": "r1", "relevance_grade": "2"},
                {**base, "reviewer_id": "r2", "relevance_grade": "2"}]
        failures, approved, _ = import_labels(rows, [])
        self.assertEqual(failures, []); self.assertEqual(approved[0]["label_origin"], "HUMAN_DOUBLE_REVIEW_CONSENSUS")
        rows[1]["relevance_grade"] = "3"
        self.assertTrue(any("requires completed adjudication" in value for value in import_labels(rows, [])[0]))
        adjudication = {"pair_id": "p1", "adjudicator_id": "a1", "final_relevance_grade": "3",
                        "final_mandatory_status": "MET", "final_seniority_status": "MET",
                        "decision_evidence_json": "[]", "final_requirement_evidence_json": "[]",
                        "adjudication_status": "COMPLETED"}
        failures, approved, _ = import_labels(rows, [adjudication])
        self.assertEqual(failures, []); self.assertEqual(approved[0]["label_origin"], "HUMAN_ADJUDICATED")

    def test_build_triplets_and_balanced_full_coverage_schedule(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); documents = root / "documents.jsonl"; pairs = root / "pairs.jsonl"; output = root / "built"
            document_rows = [{"document_id": value} for value in ("jd1", "cv1", "cv2", "cv3")]
            documents.write_text("".join(json.dumps(row) + "\n" for row in document_rows), encoding="utf-8")
            pair_rows = []
            for cv_id, grade, status in (("cv1", 3, "MET"), ("cv2", 2, "MET"), ("cv3", 0, "NOT_MET")):
                pair_rows.append({"pair_id": "p" + cv_id, "group_id": "jd1", "jd_id": "jd1", "cv_id": cv_id,
                    "relevance_grade": grade, "review_status": "APPROVED", "label_origin": "HUMAN_DOUBLE_REVIEW_CONSENSUS",
                    "requirement_evidence": [{"requirement_id": "sql", "status": status, "evidence_text": status.lower()}]})
            pairs.write_text("".join(json.dumps(row) + "\n" for row in pair_rows), encoding="utf-8")
            build(SimpleNamespace(documents=documents, pairs=pairs, output=output))
            report = json.loads((output / "build-report.json").read_text())
            self.assertEqual((report["document_triplets"], report["requirement_triplets"]), (2, 2))
            combined = root / "combined.jsonl"
            combined.write_text((output / "document-triplets.jsonl").read_text() + (output / "requirement-triplets.jsonl").read_text(), encoding="utf-8")
            schedule_path = root / "schedule.json"
            schedule(SimpleNamespace(input=combined, output=schedule_path, seed=42))
            schedule_report = json.loads(schedule_path.read_text())
            self.assertTrue(schedule_report["full_requirement_coverage"])
            self.assertEqual([row["task"] for row in schedule_report["schedule"]], ["document", "requirement"] * 2)


if __name__ == "__main__":
    unittest.main()
