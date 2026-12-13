# Báo cáo kỹ thuật E5 requirement/evidence v1

Ngày đóng băng: 2026-12-10. Trạng thái phát hành: **FAIL** — giữ
`CVJD_MATCHING_ENABLED=false`; `/ready` tiếp tục không sẵn sàng.

## 1–6. Nguyên nhân, kiến trúc và dữ liệu

1. **Nguyên nhân đã xác minh:** cosine toàn văn gom các yêu cầu thành một tín
   hiệu, bỏ sót mức đáp ứng từng yêu cầu; nhãn/template tổng hợp làm mô hình học
   shortcut; fine-tune cũ chỉ dùng cặp CV–JD; rule mạnh về literal match nhưng
   ranking hard-negative yếu; p95 concurrency cũ bị queue wait chi phối.
2. **Trước:** `0.60 * global E5 + 0.40 * rule`. **Sau:** cùng một checkpoint E5,
   ma trận requirement-query/evidence-passage, top-3 có trọng số, xác thực rule,
   rồi `0.00 * global + 0.60 * requirement + 0.40 * rule` (chọn chỉ trên dev).
3. Nguồn chính vẫn là `michaelozon/candidate-matching-synthetic`, revision và
   checksum đã ghi trong `DATASET.md`; MIT theo dataset card. Toàn bộ nhãn là
   synthetic/rule-authored, không giả nhận human review.
4. `e5_requirements.py` giữ requirement nguyên tử, required/preferred chỉ khi
   có bằng chứng, logic AND/OR, evidence text/offset/section/hash; encode đúng
   `query:`/`passage:`; cosine không tự biến thành “satisfied”.
5. 491 triplet từ 128 JD group: positive phải có evidence `matched`; negative
   phải có evidence explicit (`contradicted`: 484, `partial`: 7). Không coi cặp
   CV–JD ngẫu nhiên là negative.
6. Loss: `max(0, margin - sim(anchor, positive) + sim(anchor, negative))`;
   không dùng in-batch false negatives. Prefix training và inference đồng nhất.

## 7–10. Huấn luyện và tài nguyên

| Trial | Cấu hình | Trainable | Kết quả |
|---|---|---:|---|
| T0 | Frozen pretrained | 0 | **SELECTED** |
| T1 | LoRA r8/alpha16, query+value | 147,456 | Smoke PASS; full BLOCKED |
| T2 | LoRA r16/alpha32 | 294,912 dự kiến | BLOCKED/eliminated |
| T3 | 2 encoder layer cuối | 3,548,928 | Smoke PASS; full BLOCKED |
| T4 | 4 encoder layer cuối | lớn hơn T3 | BLOCKED/eliminated |

T1 smoke: 7.18 s, 1.11 example/s, RSS peak 862.5 MiB, swap-out delta
479,440,896 byte. T3 smoke: 4.74 s, 1.69 example/s, RSS peak 853.6 MiB,
swap-in/out delta 36,806,656/192,806,912 byte. CPU trung bình lần lượt
124.7%/99.9%. Swap I/O kéo dài vi phạm điều kiện mở rộng thí nghiệm; không dừng
container Spark không liên quan và không bịa kết quả T2/T4.

## 11–17. Ablation và đánh giá

### Development cố định (576 case, 64 JD group)

| Experiment | Macro F1 | Positive F1 | Spearman | NDCG | Pairwise |
|---|---:|---:|---:|---:|---:|
| E0 rule-only | 0.874 | 0.886 | 0.865 | 0.973 | 0.742 |
| E1 pretrained global | 0.593 | 0.694 | 0.378 | 0.836 | 0.707 |
| E2 hybrid cũ | 0.876 | 0.887 | 0.864 | 0.977 | 0.873 |
| E3 pretrained requirement | 0.897 | 0.905 | 0.865 | 0.982 | 0.875 |
| E4 evidence-aware hybrid | 0.897 | 0.904 | 0.862 | 0.982 | 0.875 |
| E5 domain-adapted global | — | — | — | — | **BLOCKED** |
| E6 domain-adapted full | — | — | — | — | **BLOCKED** |

E4−E0 macro F1 = +0.0232; paired bootstrap theo JD group, 1,000 mẫu,
CI engineering 95% `[+0.0093, +0.0360]`. Đây không phải tuyên bố statistical
significance ngoài đời thực.

### Locked-v5 mới, mở đúng một lần (288 case, 32 JD group)

| Cấu hình | Macro F1 | Positive F1 | Spearman | NDCG | Pairwise |
|---|---:|---:|---:|---:|---:|
| Rule-only | 0.884 | 0.895 | 0.867 | 0.974 | 0.740 |
| E4 selected | 0.899 | 0.906 | 0.865 | 0.984 | 0.871 |

E4−E0 macro F1 = +0.0144, bootstrap CI `[+0.0036, +0.0286]`. Accuracy theo
scenario: contradiction 1.00, learning-only 1.00, keyword stuffing 1.00,
bilingual-project 1.00, long document 1.00; hard negative 0.3125 và seniority
gap 0/6 là **FAIL**. Requirement evidence coverage xác minh trung bình 0.683;
không đồng nghĩa evidence correctness 0.90. Trường language nguồn không đủ tin
cậy để báo Vietnamese Spearman riêng: **NOT VERIFIED**.

## 18–21. Lưu trữ, runtime, bảo mật và lựa chọn

18. Migration `003_e5_embedding_parts.sql` thêm bảng `vector(384)` riêng cho
    requirement/query và evidence/passage, có model version, role, owner,
    document/content hash, offset metadata và invalidation. BiGRU `vector(128)`
    không đổi. Migration thực tế trên PostgreSQL: **NOT VERIFIED**.
19. Direct requirement benchmark: load 3.05 s; RSS peak 814.6 MiB; uncached p95
    200.6 ms; warm concurrency 8 p95 55.4 ms, 16/16 accepted. HTTP end-to-end,
    Gateway/PostgreSQL/Redis/domain calls: **NOT VERIFIED**.
20. Code giữ JWT role, CV ownership, owner-scoped lookup/cache key và event
    invalidation; contract test PASS. Test thật cross-user/Redis/service token:
    **NOT VERIFIED** do thiếu isolated secrets/database.
21. Chọn checkpoint pretrained revision `614241f...`, SHA-256 model
    `1a55775f...`. Fine-tune không đủ điều kiện đánh giá; chỉ deploy đúng một
    kiến trúc/checkpoint và feature vẫn tắt.

## 22–25. Artifact, tái lập và quyết định

Artifact chính (ignored, local):

- `ml-service/artifacts-e5/requirement-v1/{audit,calibration,selection,ablation}.json`
- `ml-service/artifacts-e5/requirement-v1/locked-v5-{once,ablation}.json`
- `ml-service/artifacts-e5/requirement-v1/runtime-direct.json`
- `ml-service/artifacts-e5/requirement-v1/{smoke-lora8,smoke-partial2}/`

Lệnh tái lập development có trong `ml-service/README.md`. Không chạy lại
locked-v4/v5. Test đã chạy: syntax/pytest contract **PASS** (10 tests), E5 model
load/train save **PASS**, Docker experiment build **PASS**. PostgreSQL migration,
Compose full stack, frontend build/lint và Playwright: **NOT VERIFIED** vì không
có môi trường/secrets phù hợp; không tuyên bố pass.

| Gate cuối | Trạng thái |
|---|---|
| Positive F1 ≥ 0.90 | PASS |
| Macro F1 ≥ 0.90 | FAIL (0.899) |
| Pairwise ≥ 0.90 | FAIL (0.871) |
| NDCG maintain/improve | PASS |
| RSS ≤ 1 GiB | PASS |
| HTTP p95 C8 ≤ 500 ms | NOT VERIFIED |
| Evidence correctness ≥ 0.90 | NOT VERIFIED |
| Seniority/experience robustness | FAIL |
| Authorization/cache isolation | NOT VERIFIED |

Khuyến nghị: không phát hành và không auto-reject ứng viên. Bước tiếp theo cần
human-reviewed multilingual requirement/evidence labels, đặc biệt seniority,
experience và same-role hard negatives; chỉ chạy lại bounded LoRA khi host hết
sustained swapping và có test stack cô lập.
