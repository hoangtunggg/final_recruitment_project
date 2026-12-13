# Experimental training data

Source: https://huggingface.co/datasets/michaelozon/candidate-matching-synthetic

Pinned revision: `178ab864dcad9910c5670d43e4bdbbb901a11f18`.

The dataset card declares MIT licensing and describes fully synthetic resumes,
jobs and positive match lists generated with Qwen 2.5. It reports 10,000 resumes,
2,500 jobs and 2,500 lists of relevant resumes. The published positives use a
must-have skill overlap rule (60% threshold), not human hiring judgments. The
repository includes source generation notebooks. Use rights follow the published
MIT declaration; upstream generation rights and actual representativeness have
not been independently certified. Data and artifacts must remain experimental.

Downloaded Parquet SHA-256:

- `resumes.parquet`: `4a25add9c3a620c4c396e867063e390fc8084f9b53ed8135def049303a29d7a4`
- `jobs.parquet`: `c13d7c7e0ab510e81117974027de1364f973a27b3cacc8fabfbd8851c352c871`
- `matches.parquet`: `dab24e40948b2da348c6df7072b5b5fe3bb6ef8cab335f88eef5d5667ee79a92`

`prepare_dataset.py --seed 42 --max-jobs 1500` produces 4,500 pairs from
1,500 JDs with unique CV IDs: one published positive, one constructed same-role
negative below the source overlap threshold and one constructed cross-role,
cross-industry zero-overlap negative. No unlisted pair is assumed negative.
The constructed negatives are heuristic labels. Positive and negative rows
sharing a JD stay in one split; CV IDs are unique. The train-only tokenizer
does not see validation or test text. The separate 208-case synthetic regression
dataset is not used for training, thresholds or tuning.

The other two investigated sources were not chosen: `0xnbk/resume-ats-score-v1-en`
derives from another dataset with unresolved upstream resume rights; the
`med2425/resume-job-fit-merged-v1` card does not declare a license and includes
derived or generated sources whose rights need review.

## Optimization dataset and locked holdout

The retained 4,500-pair source file has SHA-256
`bdcfdd182610a65cf7cc4256563d1730d7ea40678e7164caf4c0301f5d9f834c`.
`augment_training.py` adds controlled variants within the same JD groups:
alias/mixed-language positives and explicit negation, keyword-stuffing and
seniority-gap negatives. The resulting 11,496 pairs comprise 4,500 positive
and 6,996 negative labels across 1,500 JDs; SHA-256
`8615f130fea770bb85984646f0b817f41e39cce3d3b7b7749d5407cb3f1830c1`.
These added labels are rules and synthetic perturbations, not verified human
recruitment judgments. Both exact files are retained in ignored
`artifacts-v2/` for local reproduction.

Before the optimization trials, 300 additional source pairs from 100 separate
JDs were fixed in `evaluation/locked_holdout.jsonl` (SHA-256
`a02f0f88c0f87efb7f4897e775df855f040ce04616a5c1f8955be18545b90f04`).
They have no CV or JD group overlap with the augmented training file. Its
labels/results were not inspected for model selection. The 208-case
`synthetic_pairs.jsonl` remains an independent synthetic regression set and
was not used to tune the final checkpoint. Internal train/validation/test
splits retain connected CV/JD groups and train-only tokenizer fitting.

The saved source pair file is needed to reproduce the exact run: an earlier
version of `prepare_dataset.py` iterated an unordered set when choosing positive
CVs. The current preparation code sorts candidates for deterministic future
runs; rerunning preparation may yield a different 4,500-pair file.

## Graded v3 experiment

`build_v3_dataset.py` expands the retained 4,500 source pairs into 13,500
group-contained pairs across the same 1,500 JDs. It assigns explicit grades
for published positives, source-rule hard/easy negatives, aliases, practical
projects, partial requirements, contradiction, learning-only statements,
keyword stuffing, seniority gaps and long relevant documents. SHA-256:
`5f4acd57fca39f4d1951b9bffa4b918cce1abd82cd8299ac5d52d37de51e8007`.
There are 6,500 binary positives and 7,000 negatives. These grades remain
synthetic/rule-authored judgments; they are not employer decisions.

Before v3 training, `locked_v3.jsonl` was fixed at 128 independently authored
semantic cases, balanced by binary label and English/Vietnamese language;
SHA-256 `6df0318c9507f6cf8ba438c5f2ce254b19e3369f0c2a8a09dc7b9f2c00db76e4`.
It has no exact pair, CV-group or JD-group overlap with training. After v3
failed on this set, the results were treated as development evidence. A second
96-case set, `locked_v4.jsonl`, was fixed before the character-tokenizer trial;
SHA-256 `4a97e7b1b83eb7780d5bc5749b62e9c68d7aac3b9ac49943956b35014a331ffb`.
The character trial failed validation selection, so locked v4 was not scored
during the BiGRU work and remained reserved for a future independently selected candidate.

## Multilingual E5 experiment

The E5 run reused the 13,500 retained v3 pairs without adding unknown-pair
negatives. A deterministic SHA-256 group ordering selected 128 JD groups for
bounded training and 64 disjoint JD groups for development. The three existing
evaluation sets were checked for exact CV/JD pair leakage; none was found.
There are no train/development group overlaps. The audit is saved as
`artifacts-e5/data/data_audit.json`.

Only the final encoder layer was unfrozen for one 96-group, 48-step pairwise
margin-ranking trial. Labels remain synthetic and rule-authored, not employer
outcomes. Fine-tuning was rejected because it did not improve neural macro F1
or Spearman on the group-disjoint development set. The original pretrained E5
weights were therefore frozen before the single locked-v4 evaluation.

## Requirement/evidence v1 experiment (2026-12-10)

`e5_prepare_requirements.py` derives 491 requirement/evidence triplets from the
same first 128 training JD groups. Positives require deterministic matched
evidence. Hard negatives require explicit evidence classified as contradicted,
learning-only/partial, or keyword-only/unverified; arbitrary unpaired CVs are
never negatives. The retained audit records 484 contradiction and 7 partial
negatives. These are synthetic/rule-authored labels and were not human reviewed.

After selection on the unchanged 64-group development split, `locked_v5.jsonl`
was frozen from the next 32 groups in deterministic SHA-256 order (288 cases,
SHA-256 `02b2e6a8c743e2294e45d74fcc65f96c71a5d8cf8cb565968410954b6c16ecfc`).
It has no train/development JD-group overlap. It was opened once. This is an
independent synthetic engineering test, not representative recruitment
validation; no human-reviewed labels are claimed.

## Seniority/relevant-experience v2 experiment (2026-12-11)

The first targeted audit found internally contradictory labels: 21/24
development and 41/48 locked seniority-gap variants said `0 years` in the
header while retaining a non-zero duration in the body. Locked-v6 was therefore
never opened. `e5_correct_seniority_eval.py` made one bounded, documented
rule-authored correction to those variants and froze `locked_v7.jsonl` before
evaluation (192 cases/48 JD groups, SHA-256
`002417172aa340e666561f373bc334991e4082800861fd4e6f70078ece19980e`).
The set remains synthetic engineering evidence and is not human-reviewed.

The compact LoRA training file contains 34 same-JD seniority triplets from the
original first 128 training groups. The CPU run was interrupted safely after
repeated swap-out spikes; it produced no complete checkpoint or quality result.

## Domain adaptation GPU package (2026-12-11)

`e5_prepare_domain_package.py` freezes a group-disjoint package under ignored
`artifacts-e5/domain-v3/`. Document training has 128 triplets/128 JD groups;
requirement training has 488 triplets over the same 128 groups. Development
uses 64 different groups (64 document and 253 requirement triplets). The
balanced multitask schedule alternates 128 document and 128 requirement
examples rather than duplicating either task. Exact triplet duplicates are
zero in every split and train/development JD-group overlap is zero. Exact CV,
JD, positive-evidence and negative-evidence text overlap is also zero. The 68
shared requirement anchors are domain concepts such as skill names, not shared
CV evidence; this vocabulary overlap is retained intentionally.

Document negatives cover contradiction, learning-only, hard/easy mismatch,
seniority gap and keyword stuffing. Requirement negatives cover 203
contradicted, 226 partial and 59 unverified cases. Repeated synthetic anchor
templates remain substantial (415/488 requirement-training rows), so this is
engineering evidence, not representative recruitment validation. Missing CV
evidence is retained as `unverified`, never relabeled as confirmed absence.

Before any GPU training, 40 unused groups/360 cases were frozen as
`locked-v8.jsonl`, SHA-256
`622b716663c70831435fb4a007d36e19042e06cdc5a927882295354e6b937dd2`.
It has zero overlap with train, development and prior locked groups. It remains
unopened (`evaluations=0`) because no GPU-trained checkpoint was available for
development-only selection. Labels are synthetic/rule-authored and
`human_reviewed=false`.
