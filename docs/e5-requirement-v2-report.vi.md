# Báo cáo E5 Requirement-Level Matching V2

Ngày hoàn tất: 2026-12-11. Quyết định: **FAIL — không phát hành**, giữ
`CVJD_MATCHING_ENABLED=false` và pretrained E5/V1 scoring.

## 1. Root cause seniority-gap đã xác minh

- V1 chỉ validate skill; requirement loại `seniority/experience` bị
  `unverified` và không ảnh hưởng score.
- Duration cũ lấy total experience, không kiểm tra occupation relevance hay
  overlapping periods.
- 21/24 dev và 41/48 locked synthetic gap rows tự mâu thuẫn: header `0 years`
  nhưng body còn số năm cũ. Locked-v6 bị loại trước khi mở.
- Một số source positives cũng có `0 years` cho JD Mid/Senior vì upstream label
  chủ yếu dựa skill overlap. Đây là label-policy conflict, không được che bằng
  threshold tuning.

## 2. Thiết kế seniority/relevant experience

`e5_constraints.py` thêm occupation-family alias, level EN/VI, role similarity,
total/relevant duration, union các period chồng lắp, responsibility và leadership
cues, explicit minimum years, cùng trạng thái `matched/partial/contradicted/
unverified`. Overqualified không bị phạt. Missing evidence không thành negative.
Title hoặc years riêng lẻ không đủ để promote; mandatory cap chỉ dùng cho
explicit zero relevant experience ở requirement Mid+ hoặc minimum-years rõ ràng.

## 3. Dữ liệu và label

- Dev targeted corrected: 96 case/24 group.
- Locked-v7: 192 case/48 group, SHA-256
  `002417172aa340e666561f373bc334991e4082800861fd4e6f70078ece19980e`,
  mở đúng một lần.
- LoRA subset: 34 same-JD triplet từ 128 training groups, positive published
  evidence và corrected zero-experience hard negative.
- Tất cả là synthetic/rule-authored engineering evidence; `human_reviewed=false`.

## 4. Baseline và scoring development

| Slice | Metric | V1 | C1 V2 |
|---|---|---:|---:|
| Broad 576 | Macro F1 | 0.897 | 0.870 |
| Broad 576 | Pairwise | 0.875 | 0.857 |
| Seniority 96 | Macro F1 | 0.547 | 0.731 |
| Seniority 96 | Pairwise | 0.758 | 0.817 |
| Seniority 96 | Gap accuracy | 0.000 | 0.625 |

Seniority macro delta +0.184, group-bootstrap CI `[+0.112,+0.272]`. Broad
delta −0.027, CI `[-0.062,+0.000]`. Simplex search không chọn positive
constraint weight; C1 chỉ isolate mandatory cap, giữ V1 0.60 requirement /
0.40 rule. Do broad regression, C1 không được deploy.

## 5. LoRA

LoRA-r8/alpha16, query+value, batch 1, accumulation 8, length 128, LR 1e-4,
34 triplet, 2 epoch được khởi chạy trong container 2 GiB. Run bị dừng an toàn
sau swap-out lặp lại 7.4–27.6 MiB/s. Không có checkpoint hoàn chỉnh hay metric:
**BLOCKED**. Workflow CUDA tái lập nằm tại `ml-service/run_e5_lora_gpu.sh`.

## 6. Neural contribution

Trên broad V1, requirement-level E5 vẫn vượt rule-only về ranking như báo cáo
V1. Trên locked-v7 targeted, requirement E5 NDCG/pairwise là 0.953/0.742;
C1 constraint cap tăng lên 0.956/0.783. Neural signal có giá trị nhưng chưa đạt
pairwise 0.90 và hard negatives vẫn yếu.

## 7. Independent locked-v7

| Metric | V1 frozen | C1 V2 |
|---|---:|---:|
| Macro F1 | 0.478 | 0.661 |
| Positive F1 | 0.701 | 0.735 |
| Spearman | 0.241 | 0.465 |
| NDCG | 0.953 | 0.956 |
| Pairwise | 0.742 | 0.783 |
| Seniority-gap accuracy | 0.000 | 0.583 |

Macro delta +0.183, group-bootstrap CI `[+0.134,+0.235]`. Mid/Senior-only gap
accuracy 0.778 (36 cases); Junior zero-year cases được giữ partial vì không có
minimum-years rõ ràng. Không metric nào được dùng để tune sau khi mở locked-v7.

## 8. HTTP/database/security

- PostgreSQL/pgvector isolated: migrations 001–003 **PASS**; requirement/evidence
  `vector(384)`, two-version isolation, owner isolation và delete invalidation
  **PASS**.
- Redis isolated: connectivity **PASS**; matching result cache không tồn tại
  trong service này nên cross-user result-cache test không áp dụng.
- HTTP isolated: `/health` 200, `/ready` 503 fail-closed, unauthenticated match
  401 **PASS**.
- Functional match ownership/service-token và full HTTP load: **BLOCKED** bởi
  quality gate false; không bật giả gate. Temporary containers đã xóa.

## 9. Resource/performance

Locked-v7 direct p50/p95/p99: 139/371/501 ms; RSS 835 MiB. Peak RSS target
PASS. Đây không phải Gateway+DB+Redis end-to-end. HTTP concurrency 1/2/4/8:
**BLOCKED/NOT VERIFIED**, không dùng health/503 latency thay cho matching.

## 10. Files và tái lập

Chính: `e5_constraints.py`, `e5_calibrate.py`, `e5_evaluate.py`,
`e5_prepare_seniority_triplets.py`, `e5_correct_seniority_eval.py`,
`e5_score_cached_v2.py`, `run_e5_lora_gpu.sh`, test và tài liệu.

```bash
cd /home/htung/job-portal/ml-service
python3 e5_correct_seniority_eval.py --dev evaluation/seniority_dev_v2.jsonl \
  --locked evaluation/locked_v6.jsonl \
  --dev-output evaluation/seniority_dev_v2_corrected.jsonl \
  --locked-output evaluation/locked_v7.jsonl \
  --manifest artifacts-e5/requirement-v2/correction_manifest.json
# Không chạy lại locked-v7; kết quả one-time đã được lưu.
```

## 11. Gate cuối

| Gate | Trạng thái |
|---|---|
| Hybrid macro F1 ≥ 0.90 | FAIL (0.661) |
| Positive F1 ≥ 0.90 | FAIL (0.735) |
| Pairwise ≥ 0.90 | FAIL (0.783) |
| Seniority gap ≥ 0.90 | FAIL (0.583; Mid/Senior 0.778) |
| Maintain Spearman/NDCG trên locked-v7 | PASS |
| Peak RSS ≤ 1 GiB | PASS |
| HTTP p95 C8 ≤ 500 ms | NOT VERIFIED |
| DB migration/lifecycle | PASS |
| Full ownership/cache/service auth | BLOCKED |
| LoRA complete | BLOCKED |

## 12. Khuyến nghị release

Không promote C1 hoặc LoRA. Giữ pretrained E5/V1 scoring, feature flag false,
không auto-reject. Bước tiếp theo cần human-reviewed real CV timelines và JD
minimum requirements, đặc biệt role aliases và Junior-vs-entry policy; chỉ chạy
GPU LoRA rồi chọn checkpoint trên development, không mở lại locked-v5/v7.
