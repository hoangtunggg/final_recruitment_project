import json

from e5_train import tokenize, triplets


class RecordingTokenizer:
    def __call__(self, texts, **kwargs):
        return {"texts": texts, "kwargs": kwargs}


def test_tokenize_preserves_per_example_prefixes():
    result = tokenize(
        RecordingTokenizer(),
        ["document anchor", "requirement anchor"],
        ["passage: ", "query: "],
        192,
    )
    assert result["texts"] == ["passage: document anchor", "query: requirement anchor"]


def test_explicit_triplets_preserve_task_and_prefixes(tmp_path):
    source = tmp_path / "triplets.jsonl"
    rows = [
        {
            "anchor": "JD",
            "positive": "matching CV",
            "negative": "non-matching CV",
            "source_group": "group-1",
            "task": "document",
            "anchor_prefix": "passage: ",
            "evidence_prefix": "query: ",
        },
        {
            "anchor": "must know Python",
            "positive": "built Python services",
            "negative": "learning Python",
            "source_group": "group-2",
            "task": "requirement",
            "anchor_prefix": "query: ",
            "evidence_prefix": "passage: ",
        },
    ]
    source.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")

    loaded = triplets(source, 2)
    assert loaded == [
        {
            "anchor": row["anchor"],
            "positive": row["positive"],
            "negative": row["negative"],
            "group": row["source_group"],
            "task": row["task"],
            "anchor_prefix": row["anchor_prefix"],
            "evidence_prefix": row["evidence_prefix"],
        }
        for row in rows
    ]


def test_explicit_triplets_are_group_diverse_and_task_diverse(tmp_path):
    source = tmp_path / "multitask.jsonl"
    rows = []
    for group in range(4):
        for task in (("document", "requirement") if group % 2 == 0 else ("document",)):
            rows.append({"anchor": f"a-{group}-{task}", "positive": "p", "negative": "n",
                         "source_group": f"g-{group}", "task": task})
    source.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")
    loaded = triplets(source, 4)
    assert len({row["group"] for row in loaded}) == 4
    assert {row["task"] for row in loaded} == {"document", "requirement"}
