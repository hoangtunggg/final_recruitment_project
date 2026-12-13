# Experimental CV–JD matching

This feature uses one trainable architecture: shared-embedding Siamese BiGRU
with mask-aware attention. The rule-based evidence layer is not a trained model.
The feature is disabled by default. Scores trained on the current synthetic
dataset are **not** hiring probabilities or validated recruitment judgments.

## Data and training

Read [DATASET.md](DATASET.md) before using the training data. The independent
208-case dataset is at `evaluation/synthetic_pairs.jsonl` (SHA-256
`bf961e44a86a61543e12106a34c6c500ed55037baf209060a6c19452b2d03ab3`).
It is never passed to `train.py`.

```bash
python3 -m venv /tmp/cvjd-ml-env
/tmp/cvjd-ml-env/bin/pip install -r ml-service/requirements.txt
mkdir -p /tmp/cvjd-data
curl -fL 'https://huggingface.co/datasets/michaelozon/candidate-matching-synthetic/resolve/178ab864dcad9910c5670d43e4bdbbb901a11f18/resumes/train-00000-of-00001.parquet' -o /tmp/cvjd-data/resumes.parquet
curl -fL 'https://huggingface.co/datasets/michaelozon/candidate-matching-synthetic/resolve/178ab864dcad9910c5670d43e4bdbbb901a11f18/jobs/train-00000-of-00001.parquet' -o /tmp/cvjd-data/jobs.parquet
curl -fL 'https://huggingface.co/datasets/michaelozon/candidate-matching-synthetic/resolve/178ab864dcad9910c5670d43e4bdbbb901a11f18/matches/train-00000-of-00001.parquet' -o /tmp/cvjd-data/matches.parquet
/tmp/cvjd-ml-env/bin/python ml-service/prepare_dataset.py \
  --source-dir /tmp/cvjd-data --output /tmp/cvjd-data/train_pairs.jsonl --max-jobs 1500 --seed 42
OMP_NUM_THREADS=2 TF_NUM_INTEROP_THREADS=2 TF_NUM_INTRAOP_THREADS=2 \
  /tmp/cvjd-ml-env/bin/python ml-service/train.py \
  --data /tmp/cvjd-data/train_pairs.jsonl --license-record ml-service/DATASET.md \
  --output ml-service/artifacts --epochs 5 --cv-length 128 --jd-length 128 \
  --evaluate-test
/tmp/cvjd-ml-env/bin/python ml-service/evaluate_regression.py \
  --dataset ml-service/evaluation/synthetic_pairs.jsonl \
  --artifacts ml-service/artifacts --output ml-service/artifacts/regression_metrics.json
```

The 128/128 length is CPU-bounded. Experimental inference now selects at most
four CV chunks and three JD chunks using section and requirement cues while
preserving leading/trailing context. It reports selected versus total tokens;
text over 30,000 characters is explicitly rejected. `train.py` still rejects
long training pairs rather than silently truncating. Artifacts are excluded
from Git.

At revision `178ab864`, the 4,500-pair run split into 3,150 train, 675
validation and 675 test rows. Positive-class test precision/recall/F1 were
0.554/0.680/0.611. On the separate 208-case regression set, 192 were scored
and 16 long cases were explicitly rejected; accuracy was 0.552 and macro F1
was 0.452 at the predeclared 0.5 decision threshold. On those same 192 cases,
the earlier deterministic skill-overlap and TF-IDF baselines had positive-class
F1 scores 0.744 and 0.720. These are synthetic data results only.

## Optimization experiment (2026-11-26)

The candidate checkpoint is retained separately in ignored `artifacts-v2/`;
the baseline `artifacts/` is unchanged. The training file contains 11,496
synthetic/rule-labeled pairs. Two validation-only trials selected embedding
128, GRU 64, learning rate 0.001, dropout 0.3, batch 32 and class weighting.
Trial A validation macro F1 was 0.844; trial B (embedding 64, GRU 32, learning
rate 0.0005) was 0.839. The three-epoch full-data run reached internal test
macro F1 0.850 and positive F1 0.834, but independent results were weaker.

| Evaluation at fixed 0.5 threshold | Baseline neural macro / positive F1 | Candidate neural macro / positive F1 | Candidate hybrid macro / positive F1 | Literal skill overlap macro / positive F1 | TF-IDF macro / positive F1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Locked 300 cases | 0.702 / 0.621 | 0.626 / 0.608 | 0.765 / 0.729 | 0.878 / 0.851 | 0.421 / 0.039 |
| Regression 208 cases | 0.444 / 0.685 | 0.534 / 0.377 | 0.575 / 0.444 | 0.624 / 0.772 | 0.690 / 0.736 |

Both neural checkpoints were scored on exactly the same 300 and 208 cases
with bounded chunk selection. Hybrid scoring combines 70% neural and 30%
explicit required-skill evidence when requirements are available. These
weights and the decision threshold predate this experiment and were not
changed using holdout results. The locked set derives labels from a skill
overlap rule, explaining why direct overlap performs unusually well there.
Scores are not calibrated hiring probabilities. The candidate checkpoint
fails the proposed macro F1 ≥0.75 and positive F1 ≥0.80 gates and is not
promoted. Independent representative data is still required.

The previous neural model clustered most regression scores around 0.5–0.6,
misclassifying 84 of 96 negative cases. The new model reduces those false
positives to zero but misses 86 of 112 positive cases. Its low scores on
short bilingual regression text contrast with the longer source-style CV/JD
pairs used for training. The high internal split score therefore does not
transfer to independently generated phrasing and labels; the source's
skill-overlap labels also differ from the regression set's partial-match
labels. More training on the same synthetic patterns is not a justified fix.

All 208 regression cases were processed, including 16 long cases; mean token
coverage was 95.3%, with some long-document context omitted by the bound.
Neural negation and keyword-stuffing classification was 16/16 each, but only
10/16 long positive cases were classified correctly. English regression macro
F1 was 0.490 and Vietnamese macro F1 was 0.575; the locked set is English
only. Synthetic requirement-status checks were 624/624, which does not
establish accuracy on real CVs. Warm regression p95 was 209 ms; peak
evaluation RSS was about 602 MiB. The offline concurrency benchmark and
predictions are retained in `artifacts-v2/`. HTTP, authorization and cross-user
Redis cache behavior for this checkpoint were not verified because the
feature remains disabled.

Offline model load took 0.35 s and the first inference 0.86 s; steady RSS was
about 521 MiB and peak RSS about 579 MiB in that benchmark. CPU use was
about 132% of one core over 3.81 s. With 16 requests per level, concurrency
1 and 2 completed all requests at 12.11 and 16.09 requests/s (warm p95 86
and 141 ms). At concurrency 4 and 8, the service's
two-slot capacity rule accepted 2/16 and rejected 14/16 immediately at each
level. These are direct-process measurements, not HTTP load-test results.
A separate cold Docker process, including container startup, Python/TensorFlow
imports, model load and one prediction, took 11.71 s on this host.

## Generalization experiment (2026-12-01)

V3 keeps the same Siamese BiGRU and mask-aware attention. The only learning
change is a registered loss combining soft-label binary cross-entropy with
within-JD pairwise ordering. Data grew to 13,500 group-contained pairs with
grades for aliases, partial matches, project evidence, contradiction,
learning-only statements, seniority gaps and long evidence. There are no exact
pair duplicates or CV/JD group overlaps across the 1,050/225/225 group split.

Four bounded validation trials compared binary, graded-only and pairwise
weights 0.25 and 0.10. Their neural macro F1 / pairwise accuracy were
0.887/0.686, 0.842/0.779, 0.839/0.782 and 0.852/0.779 respectively. Weight
0.10 had the best predeclared mean of classification and ranking quality and
was frozen for the full run. Full internal validation/test macro F1 was
0.887/0.891 and validation pairwise accuracy was 0.867. These internal results
did not generalize.

| Frozen model on locked v3 (128 cases) | Macro F1 | Positive F1 | Spearman | NDCG | Pairwise accuracy |
| --- | ---: | ---: | ---: | ---: | ---: |
| v1 neural | 0.486 | 0.639 | 0.082 | 0.757 | 0.514 |
| v2 neural | 0.523 | 0.534 | 0.193 | 0.869 | 0.678 |
| v3 neural | 0.333 | 0.667 | 0.049 | 0.817 | 0.544 |
| v3 deterministic rules | 0.865 | 0.883 | n/a | n/a | n/a |
| v3 calibrated hybrid | 0.564 | 0.727 | 0.726 | n/a | n/a |

V3 neural predicted every case positive: confusion matrix `[[0,64],[0,64]]`.
Its word-token OOV rate was 51.2% on the old bilingual regression set and
77.0% on locked v3, versus 0% for the same-source v2 holdout. Positive and
negative training tokens also remain strongly tied to generated phrases. This
confirms vocabulary/distribution shift and template shortcut learning. A
character-tokenizer trial reduced the OOV mechanism but validation macro F1
fell to 0.619 and pairwise accuracy to 0.650, so it was rejected without
opening the separately locked v4 set. V4 remains unscored for future work.

The deterministic evidence parser now applies list-level negation, learning
and keyword-only cues in English and Vietnamese. Explicit contradiction caps
the combined result, while absent evidence remains `unverified`. On locked v3,
rules alone outperformed every neural and hybrid result; the 75% neural hybrid
still let non-contradiction negatives through. No scoring weights were changed
from locked-test results.

The inference service now has two model slots plus a bounded eight-request
queue with a two-second wait limit. In the direct-process benchmark all 16
requests succeeded at concurrency 1, 2, 4 and 8. Throughput peaked at 13.39
requests/s at concurrency 2. At concurrency 8, queue-wait p95 was 996 ms and
end-to-end p95 was 1,151 ms, so overload is explicit and bounded but the
500-ms latency target is missed. Peak RSS was 577 MiB. Express request
deduplication, user-scoped Redis keys and a five-minute cache remain unchanged;
their cross-user behavior was not exercised with the rejected checkpoint.

The rejected checkpoint and all predictions, calibrations, trials, analyses
and runtime results are retained under ignored `artifacts-v3/`. V1/v2 artifacts
remain unchanged. The feature flag stays false and the ML service is not
promoted. Reproduction commands:

```bash
python3 ml-service/build_v3_dataset.py \
  --base ml-service/artifacts-v2/base_training_pairs.jsonl \
  --output ml-service/artifacts-v3/training_pairs.jsonl
docker run --rm --network none --user "$(id -u):$(id -g)" \
  -v "$PWD/ml-service:/work" -w /work -e HOME=/tmp \
  --entrypoint python job-portal-ml-service train.py \
  --data artifacts-v3/training_pairs.jsonl --license-record DATASET.md \
  --output artifacts-v3/reproduced --epochs 3 --cv-length 128 \
  --jd-length 128 --batch-size 32 --objective graded_pairwise \
  --ranking-weight .10 --evaluate-test
```

Reproduce the saved checkpoint from the exact retained training file:

```bash
OMP_NUM_THREADS=2 TF_NUM_INTEROP_THREADS=2 TF_NUM_INTRAOP_THREADS=2 \
  /tmp/cvjd-ml-env/bin/python ml-service/train.py \
  --data ml-service/artifacts-v2/augmented_training_pairs.jsonl \
  --license-record ml-service/DATASET.md --output /tmp/cvjd-reproduced \
  --epochs 3 --cv-length 128 --jd-length 128 --balanced-classes \
  --batch-size 32 --evaluate-test
/tmp/cvjd-ml-env/bin/python ml-service/evaluate_regression.py \
  --dataset ml-service/evaluation/locked_holdout.jsonl \
  --artifacts /tmp/cvjd-reproduced --output /tmp/cvjd-holdout-check.json
/tmp/cvjd-ml-env/bin/python ml-service/evaluate_regression.py \
  --dataset ml-service/evaluation/synthetic_pairs.jsonl \
  --artifacts /tmp/cvjd-reproduced --output /tmp/cvjd-regression-check.json
```

## Private service and feature flag

```bash
docker compose --profile ml up -d --build ml-service
docker compose --profile ml ps
```

The ML service has no published host port. `/health` reports process status;
`/ready` returns 503 without all local artifacts. The frontend and Express
route require `CVJD_MATCHING_ENABLED=true` at Compose startup. Leave it false
until independent validation is acceptable. The ML service additionally
requires independent macro F1 ≥0.70, input coverage ≥95%, and mean neural
scores below 0.5 on negation and keyword-stuffing cases. The current artifact
does not satisfy these gates, so `/ready` remains 503 even if the UI flag is
enabled. These gates control availability; they are not training thresholds.
The Express endpoint is
`POST /api/matches/jobs/:jobId/resumes/:resumeId` for an authenticated Candidate
who owns the CV; it returns 503 when disabled. Redis caching, when available,
uses user ID, job ID, CV ID and content fingerprint with a five-minute TTL.
Set a new `CVJD_MODEL_VERSION` when replacing model artifacts to invalidate
previously cached analyses.

## Multilingual E5 Small replacement (2026-12-01)

The replacement uses only `intfloat/multilingual-e5-small`, revision
`614241f622f53c4eeff9890bdc4f31cfecc418b3` (MIT), loaded from reviewed local
safetensors with remote code and network access disabled. Its 384-dimensional
embeddings use NFC normalization, `query:` for CVs, `passage:` for JDs,
attention-mask mean pooling, L2 normalization and bounded section-aware chunks
of at most 512 tokens. Raw cosine remains separate from the displayed hybrid
relevance index and is never presented as a probability.

The 96-group pairwise fine-tune was rejected on group-disjoint development
data: neural macro F1/Spearman were 0.592/0.375 versus 0.593/0.378 for the
pretrained weights. The selected pretrained candidate used a development-only
hybrid neural weight of 0.60. On locked-v4, evaluated exactly once, neural
macro F1/positive F1/Spearman were 0.695/0.724/0.628; rule-only macro F1 was
0.873; hybrid macro F1/positive F1/Spearman were 0.873/0.889/0.778. English and
Vietnamese hybrid macro F1 were both 0.873. Neural classification gates failed,
so `CVJD_MATCHING_ENABLED` remains false and `/ready` intentionally returns 503.

The pgvector migration creates a separate `e5_embeddings vector(384)` table;
existing BiGRU `vector(128)` rows are preserved. Exact cosine search remains in
use because the current volume does not justify HNSW. Database migration,
authorization, Redis isolation and full HTTP end-to-end behavior were not run
because the microservices secret environment is unavailable.

Reproduce the local E5 workflow (large ignored artifacts are required):

```bash
python3 -m venv /tmp/jobportal-e5-venv
/tmp/jobportal-e5-venv/bin/pip install -r ml-service/requirements-e5.txt
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
  /tmp/jobportal-e5-venv/bin/python ml-service/e5_prepare_data.py \
  --data ml-service/artifacts-v3/training_pairs.jsonl \
  --evaluation ml-service/evaluation/synthetic_pairs.jsonl \
  --evaluation ml-service/evaluation/locked_holdout.jsonl \
  --evaluation ml-service/evaluation/locked_v3.jsonl \
  --output-dir ml-service/artifacts-e5/data
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
  /tmp/jobportal-e5-venv/bin/python ml-service/e5_train.py \
  --model ml-service/artifacts-e5/pretrained \
  --train ml-service/artifacts-e5/data/train.jsonl \
  --output ml-service/artifacts-e5/reproduced-candidate \
  --max-groups 96 --max-length 192 --batch-size 2 --epochs 1
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
  /tmp/jobportal-e5-venv/bin/python ml-service/e5_evaluate.py \
  --dataset ml-service/evaluation/synthetic_pairs.jsonl \
  --model ml-service/artifacts-e5/pretrained \
  --calibration ml-service/artifacts-e5/pretrained_calibration.json \
  --output /tmp/e5-regression.json
```

Do not run locked-v4 again. Its one permitted final evaluation is already
recorded in `artifacts-e5/selection.json` and `final_locked_v4.json`.

Service output is versioned `experimental-v1`. It distinguishes text evidence
from unverified requirements. Unverified means no evidence in this CV, not
proof that the candidate lacks the skill. Current Job schema has no separate
preferred skills column; this service does not infer one from prose.

## Requirement-level E5 experiment (2026-12-10)

The selected checkpoint remains the reviewed pretrained multilingual E5 Small.
The new scorer extracts explicit atomic requirements and offset-preserving CV
evidence chunks, embeds requirements as `query:` and evidence as `passage:`,
retrieves bounded top-3 evidence, then validates contradiction/learning/keyword
cues deterministically. Cosine retrieval alone never marks a requirement as
satisfied. Development-only calibration selected 60% requirement semantic and
40% deterministic rule evidence; global document cosine received zero weight.

On 576 group-disjoint development cases, rule-only macro F1/pairwise accuracy
were 0.874/0.742 and the selected scorer reached 0.897/0.875. A paired
JD-group bootstrap estimated macro-F1 delta +0.0232 (synthetic-engineering 95%
interval +0.0093 to +0.0360). On locked-v5, opened once after freezing, the
selected scorer reached macro F1 0.899, positive F1 0.906, Spearman 0.865,
NDCG 0.984, and pairwise accuracy 0.871. Seniority-gap accuracy was 0/6, so the
quality gate fails.

LoRA-r8 and final-two-layer smoke runs were technically valid (147,456 and
3,548,928 trainable parameters), but short runs caused sustained swap I/O.
Full T1-T4 training was therefore stopped under the resource policy; rank-16
LoRA and final-four-layer trials were eliminated. The direct requirement-level
benchmark used 815 MiB peak RSS, uncached p95 201 ms, and warm concurrency-8
p95 55 ms. It excludes HTTP, PostgreSQL, Redis, and domain-service latency.

Requirement and evidence vectors are stored separately in versioned
`vector(384)` rows with retrieval role, content/document hashes, owner, offsets,
and invalidation. Existing BiGRU `vector(128)` data is unchanged. Full database,
HTTP, authorization, and cross-user cache tests remain unverified because the
isolated service secrets/database were unavailable. Keep
`CVJD_MATCHING_ENABLED=false`; `/ready` must remain unavailable.

Reproduction:

```bash
python3 ml-service/e5_prepare_requirements.py \
  --data ml-service/artifacts-v3/training_pairs.jsonl \
  --output ml-service/artifacts-e5/requirement-v1/triplets.jsonl \
  --audit ml-service/artifacts-e5/requirement-v1/audit.json --max-groups 128
docker build -f ml-service/Dockerfile.e5-experiment -t job-portal-e5-experiment:local .
docker run --rm --network none -v "$PWD/ml-service:/work" -w /work \
  --entrypoint python job-portal-e5-experiment:local e5_evaluate.py \
  --dataset artifacts-e5/data/dev.jsonl --model artifacts-e5/pretrained \
  --output artifacts-e5/requirement-v1/t0-dev.json
docker run --rm --network none -v "$PWD/ml-service:/work" -w /work \
  --entrypoint python job-portal-e5-experiment:local e5_calibrate.py \
  --evaluation artifacts-e5/requirement-v1/t0-dev.json \
  --output artifacts-e5/requirement-v1/calibration.json
```

Do not rerun locked-v4 or locked-v5. Their one-time results are retained.

## Requirement-level V2: seniority and relevant experience

V2 adds occupation-family aliases, English/Vietnamese seniority normalization,
explicit minimum-year checks, relevant-vs-total duration, overlap-safe timeline
union, responsibility/leadership evidence and uncertainty states. A mandatory
cap is available only when its calibration explicitly enables it; the retained
V1 runtime calibration therefore remains numerically unchanged.

On corrected seniority development data, candidate C1 (V1 weights plus explicit
zero-relevant-experience cap for Mid+) improved macro F1 from 0.547 to 0.731,
pairwise accuracy from 0.758 to 0.817 and seniority-gap accuracy from 0 to
0.625. Broad development macro F1 fell from 0.897 to 0.870, so it was not
eligible for deployment. On locked-v7, opened once, V1→C1 macro F1 was
0.478→0.661, pairwise 0.742→0.783 and gap accuracy 0→0.583; all release targets
still failed. The pretrained V1 checkpoint/scoring remains deployed locally
behind the disabled feature flag.

The bounded LoRA-r8 run (34 triplets, batch 1, accumulation 8, length 128) was
stopped after repeated 7–28 MiB/s swap-out spikes and produced no checkpoint.
`run_e5_lora_gpu.sh` is the reproducible CUDA workflow. Full matching HTTP load
testing remains blocked by the legitimate failed quality gate; isolated
PostgreSQL migrations/lifecycle, Redis availability, HTTP 401 and fail-closed
503 behavior were verified.

## Domain-specific E5 GPU package

The reproducible T0–T3 package keeps the pinned multilingual E5 Small revision,
fixed V1 scoring/calibration and LoRA-r8 on attention `query`/`value` only.
T1 is document matching, T2 is requirement/evidence matching, and T3 is an
alternating 50/50 multitask schedule. Each trial consumes at most 128 examples
per epoch with the same five-epoch ceiling, early stopping and development-only
selection gates. Per-example E5 prefixes are preserved in mixed batches.

On a CUDA 12.4-capable Linux host:

```bash
cd /home/htung/job-portal
python3 -m venv /tmp/jobportal-e5-gpu
source /tmp/jobportal-e5-gpu/bin/activate
python -m pip install --upgrade pip
python -m pip install -r ml-service/requirements-e5-gpu.txt
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
  bash ml-service/run_e5_lora_gpu.sh
```

Dependency installation may use the network; verification, training and
evaluation are offline and use the already reviewed local model. The verifier
checks CUDA, pinned model/tokenizer hashes, every dataset checksum and all split
overlap gates before training. `locked-v8` is deliberately excluded from the
runner. Do not evaluate it until a checkpoint has been frozen by
`gpu-runs/selection.json` and independently reviewed. On the current host the
workflow is BLOCKED because no CUDA GPU is available; do not substitute a full
CPU run. The selected runtime therefore remains pretrained E5 with V1 scoring,
and `CVJD_MATCHING_ENABLED=false`.

## Kaggle and Colab portable package

`e5_build_portable_package.py` creates a checksummed archive containing only
the synthetic/rule-authored train/development data, T0–T3 code, fixed V1
calibration, notebooks and provenance. It excludes the base model, private or
production data and every locked evaluation dataset. The reviewed base model is
uploaded separately and verified by revision plus model/tokenizer hashes.

```bash
python3 ml-service/e5_build_portable_package.py \
  --output ml-service/artifacts-e5/e5-domain-gpu-portable.tar.gz
python3 ml-service/artifacts-e5/e5-domain-gpu-portable/e5_verify_portable.py \
  --package ml-service/artifacts-e5/e5-domain-gpu-portable
```

The Kaggle and Colab notebooks are under `notebooks/`. Cloud execution never
contains or reads locked-v8. Downloaded results must pass
`e5_import_candidate.py` and are imported into a new versioned directory; they
do not replace the current runtime model. `e5_evaluate_locked_v8.py` is a
separate local-only, explicit, one-attempt final evaluation entrypoint. See
`docs/e5-kaggle-colab-guide.vi.md` for upload and execution instructions.
