# Báo cáo Domain-specific E5 GPU Fine-tuning

Ngày hoàn tất gói chạy: 2026-12-11. Quyết định hiện tại: **BLOCKED — chưa có
CUDA GPU**, không promote checkpoint, không mở locked-v8, giữ
`CVJD_MATCHING_ENABLED=false`.

## 1. Kết luận điều tra V2

Regression V2 không chứng minh pretrained E5 yếu đi: checkpoint vẫn là cùng
revision và cùng hash. Chênh lệch chủ yếu đến từ locked-v7 tập trung vào
seniority/relevant-experience, label duration mâu thuẫn đã phải sửa trước khi
freeze, và constraint cap mới. C1 cải thiện targeted dev nhưng làm broad dev
macro F1 giảm 0.897→0.870. Vì vậy constraint chỉ là evidence layer, không được
dùng để thay đổi pretrained embedding hoặc tune theo locked-v5/v7.

## 2. Audit dữ liệu domain

| Split | Ví dụ | Nhóm | Exact duplicate | Repeated anchor template |
|---|---:|---:|---:|---:|
| Document train/dev | 128 / 64 | 128 / 64 | 0 / 0 | 0 / 0 |
| Requirement train/dev | 488 / 253 | 128 / 64 | 0 / 0 | 415 / 185 |
| Multitask train/dev | 256 / 128 | 128 / 64 | 0 / 0 | 67 / 27 |

Train/dev group overlap bằng 0. Document-train phân bố 24 learning-only, 32
contradiction, 25 hard mismatch, 30 easy mismatch, 8 seniority-gap và 9
keyword-stuffing negatives. Requirement-train có 203 contradicted, 226 partial
và 59 unverified negatives. Template repetition cao và không có nhãn tuyển dụng
do người đánh giá; `human_reviewed=false`. Missing evidence không bị biến thành
confirmed negative. Exact CV, JD, positive-evidence và negative-evidence overlap
đều bằng 0 sau lọc; 68 requirement anchor dùng chung chỉ là domain concepts như
tên skill, không phải CV evidence dùng lại.

## 3. Thiết kế T0–T3 và công bằng tài nguyên

| Trial | Dữ liệu | Checkpoint/kết quả |
|---|---|---|
| T0 | Không train | Pretrained baseline, có metric dev |
| T1 | 128 document triplet/epoch | BLOCKED: CUDA unavailable |
| T2 | 128 requirement triplet/epoch | BLOCKED: CUDA unavailable |
| T3 | 64 document + 64 requirement/epoch | BLOCKED: CUDA unavailable |

T1–T3 dùng cùng LoRA-r8/alpha16, target `query,value`, 147,456 tham số trainable,
length 192, batch 2, accumulation 4, LR 1e-4, margin 0.12, tối đa 5 epoch,
patience 2 và seed 42. T3 giữ prefix riêng cho từng example trong mixed batch.
Selection chỉ dùng development và yêu cầu neural macro +0.005, Spearman không
giảm quá 0.005, requirement pairwise và hybrid macro không kém T0.

## 4. Baseline và kết quả thực có

T0 development với scoring/calibration V1 cố định: neural macro F1 0.3383,
positive F1 0.6565, Spearman 0.3778, neural pairwise 0.7067; requirement
pairwise 0.8750; hybrid macro F1 0.8576, Spearman 0.8552 và pairwise 0.8612.

Chỉ có smoke kỹ thuật CPU hai example, không phải trial chất lượng: train loss
0.13782, validation loss 0.12065, 4.96 giây, peak RSS 839.8 MiB. LoRA merge có
cosine 1.0000001 và max drift 3.73e-8. Dù rất nhỏ, run tạo khoảng 353 MiB
swap-out; vì vậy không chạy full T1–T3 trên CPU. Không có loss curve, throughput
GPU, so sánh pretrained/fine-tuned, scoring ablation hoặc multitask contribution
để báo cáo; các mục này là **BLOCKED**, không được suy diễn từ smoke run.

## 5. GPU và workflow tái lập

Host hiện tại có Intel HD 520 và AMD Radeon R7 display adapter, không có NVIDIA
CUDA hay `nvidia-smi`. Verifier trong image PyTorch trả exit 1 với
`Package hashes PASS; CUDA GPU unavailable; do not start training` và không tạo
result artifact.
Gói pin PyTorch 2.6.0 CUDA 12.4 và toàn bộ dependency/version/hash trong
`requirements-e5-gpu.txt` cùng `gpu-package-manifest.json`.

```bash
cd /home/htung/job-portal
python3 -m venv /tmp/jobportal-e5-gpu
source /tmp/jobportal-e5-gpu/bin/activate
python -m pip install --upgrade pip
python -m pip install -r ml-service/requirements-e5-gpu.txt
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
  bash ml-service/run_e5_lora_gpu.sh
```

Network chỉ cần cho cài dependency. Model/data đã local và training chạy
offline. Runner fail-fast trước T0–T3 nếu CUDA, hash hoặc overlap gate sai.

## 6. Locked-v8 và checkpoint cuối

Locked-v8 đã freeze trước training: 40 nhóm/360 case, SHA-256
`622b716663c70831435fb4a007d36e19042e06cdc5a927882295354e6b937dd2`,
overlap bằng 0, `opened=false`, `evaluations=0`. Không có candidate thắng
development nên independent evaluation vẫn BLOCKED. Không mở lại locked-v5/v7.

Checkpoint được giữ là pretrained multilingual-e5-small revision
`614241f622f53c4eeff9890bdc4f31cfecc418b3`, model SHA-256
`1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477`,
V1 scoring 0.60 requirement/0.40 rule. Model safetensors khoảng 449 MiB; không
có candidate mới để benchmark latency/RSS/HTTP. Baseline V1 direct-process gần
nhất có tổng artifact 493,292,628 byte, load 3.05 giây, loaded/peak RSS
696/815 MiB, uncached p50/p95 114/201 ms; warm concurrency 1/2/4/8 hoàn tất
16/16 request với error rate 0 và p95 lần lượt 12/25/98/55 ms. Benchmark này
không gồm HTTP, PostgreSQL, Redis hay domain-service. HTTP candidate và cold
cache candidate vẫn **NOT VERIFIED**; không dùng health/503 latency thay cho
matching benchmark.

Vì chưa có candidate được development chọn, các metric locked-v8 gồm macro và
positive F1, Spearman, NDCG, pairwise, requirement-evidence precision/recall,
seniority/experience, EN/VI/cross-language, occupation, hard negatives và paired
bootstrap CI đều **BLOCKED/NOT MEASURED**. Đây là chủ ý bảo vệ independent test,
không phải dữ liệu thiếu trong báo cáo.

## 7. Artifact và gate

Mã chính: `e5_prepare_domain_package.py`, `e5_train.py`,
`e5_verify_gpu_package.py`, `e5_compare_domain_trials.py`,
`e5_manifest_gpu_package.py`, `run_e5_lora_gpu.sh` và
`requirements-e5-gpu.txt`. Audit/manifest/smoke nằm dưới ignored
`artifacts-e5/domain-v3/`.

| Gate | Trạng thái |
|---|---|
| Data checksum và zero overlap | PASS |
| LoRA target/merge smoke | PASS |
| CUDA verification | BLOCKED (không có CUDA GPU) |
| T1–T3 training/selection | BLOCKED |
| Locked-v8 frozen, chưa mở | PASS |
| Fine-tuned quality/performance | NOT MEASURED |
| Runtime/feature flag không đổi | PASS |

Hành động tiếp theo duy nhất là chuyển nguyên package sang host CUDA phù hợp,
chạy runner offline, review `gpu-runs/selection.json`, rồi mới quyết định có mở
locked-v8 đúng một lần hay không.
