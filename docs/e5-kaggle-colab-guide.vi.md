# Hướng dẫn chạy E5 Domain T0–T3 trên Kaggle và Colab

Ngày đóng gói: 2026-12-11. Gói này chỉ chuẩn bị workflow; chưa có GPU trial nào
được chạy. Runtime local vẫn là pretrained E5 + V1 scoring và
`CVJD_MATCHING_ENABLED=false`.

## 1. Artifact bàn giao

- Archive: `ml-service/artifacts-e5/e5-domain-gpu-portable.tar.gz`, 145,942
  byte, SHA-256
  `fb7b95162880f4fa9d1c1731625b219297d0613cd45ba3b25cf9da1c6eff5a44`.
- Archive checksum: file cạnh archive với hậu tố `.tar.gz.sha256`, 96 byte.
- Workspace đã giải nén: `ml-service/artifacts-e5/e5-domain-gpu-portable/`,
  2,357,174 byte, gồm 30 payload file và `PACKAGE_MANIFEST.json`.
- Kaggle notebook: `notebooks/e5_domain_training_kaggle.ipynb`.
- Colab notebook: `notebooks/e5_domain_training_colab.ipynb`.
- Local importer: `ml-service/e5_import_candidate.py`.
- Final local-only entrypoint: `ml-service/e5_evaluate_locked_v8.py`.

Archive chứa scripts train/evaluate/selection/export/import, runner, dependency
manifest, config, provenance/license, six task train/dev files, development
evaluation, V1 calibration và hai notebook. Base model được cung cấp riêng.

Archive không chứa locked-v8 hoặc locked set khác, production/private CV,
database, secret, credential, Git history, service ứng dụng, checkpoint cũ hay
base model 493 MB. `dataset-manifest.json` chỉ giữ metadata/checksum locked-v8,
không có row đánh giá.

## 2. GPU và dependency

Cần một NVIDIA CUDA GPU duy nhất; T4 16 GB hoặc tốt hơn là cấu hình tham chiếu.
Notebook tái sử dụng CUDA-enabled PyTorch do Kaggle/Colab cài sẵn, kiểm tra
`torch.cuda.is_available()`, CUDA build, tên GPU, VRAM và BF16 trước khi train.
Không cài CUDA toolkit. `requirements-e5-portable.txt` chỉ pin dependency Python
không gồm PyTorch. Probe LoRA thử batch 1/2/4/8 có giới hạn và chọn batch lớn
nhất chạy được; có thể override bằng `E5_GPU_BATCH_SIZE`.

AMP tự chọn BF16 khi GPU hỗ trợ, nếu không dùng FP16 GradScaler. Mỗi epoch lưu
atomic `training_state.pt`; chạy lại runner dùng `--resume`, early stopping,
gradient accumulation và clipping vẫn giữ nguyên.

## 3. Chuẩn bị base model riêng

Chỉ dùng thư mục local đã review:

```text
ml-service/artifacts-e5/pretrained/
```

Thư mục model local hiện có kích thước 493,292,628 byte. Model revision phải là
`614241f622f53c4eeff9890bdc4f31cfecc418b3`, model
SHA-256 `1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477`
và tokenizer SHA-256
`0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39`.
Verifier từ chối model khác. Không tải model động trong training cell.

Nếu cần upload dạng archive riêng:

```bash
cd /home/htung/job-portal
tar -czf /tmp/multilingual-e5-small-reviewed.tar.gz \
  -C ml-service/artifacts-e5/pretrained .
```

## 4. Kaggle

1. Tạo private Kaggle Dataset A chứa portable archive và file `.sha256`.
2. Tạo private Kaggle Dataset B chứa các file của reviewed base model.
3. Không upload `locked-v8.jsonl`, toàn bộ `evaluation/`, `.env` hoặc artifact
   production.
4. Import `notebooks/e5_domain_training_kaggle.ipynb`, attach A và B, chọn một
   GPU trong Notebook settings.
5. Bật Internet chỉ khi dependency cell cần PyPI; sau cell này workflow đặt
   `HF_HUB_OFFLINE=1` và `TRANSFORMERS_OFFLINE=1`.
6. Chạy tuần tự sáu cell. Cell training thực hiện GPU probe, T0, T1, T2, T3 và
   development-only selection. Nếu session dừng, attach/persist working output
   rồi chạy lại để resume từ epoch đã hoàn tất.
7. Tải `e5-selected-export.tar.gz` từ Kaggle Output.

## 5. Google Colab

1. Chọn GPU runtime.
2. Upload/mount portable archive, `.sha256` và extracted reviewed model directory.
3. Đặt `E5_COLAB_ARCHIVE`, `E5_COLAB_MODEL`, `E5_COLAB_WORK` nếu không dùng
   đường dẫn mặc định `/content/...`.
4. Chạy notebook tuần tự. Dependency cell có thể yêu cầu restart runtime; sau
   restart chạy lại từ đầu, package checksum vẫn được kiểm tra.
5. Training cell chạy offline và có resume. Để giữ state qua session, đặt
   `E5_COLAB_WORK` trên Google Drive.
6. Cell cuối tạo và download `e5-selected-export.tar.gz`.

## 6. Kết quả development và selection

Mỗi T1–T3 giữ merged safetensors, tokenizer, train loss/history, thời gian,
throughput, trainable parameters, peak allocated/reserved GPU memory và resume
state. Các file `T0-dev.json` đến `T3-dev.json` giữ macro/positive F1,
Spearman, NDCG, pairwise, requirement/rule/hybrid evidence metrics cùng slices
do evaluator hiện có cung cấp. `selection.json` chỉ dùng development gates.

Exporter chỉ đưa một model vào result: trial được chọn, hoặc pretrained T0 nếu
không candidate nào cải thiện đủ. Locked-v8 không được truy cập trên cloud.

## 7. Download, verify và import local

```bash
cd /home/htung/job-portal
mkdir -p /tmp/e5-cloud-export
tar -xzf /path/to/e5-selected-export.tar.gz -C /tmp/e5-cloud-export
python3 ml-service/e5_import_candidate.py \
  --export /tmp/e5-cloud-export \
  --destination-root ml-service/artifacts-e5/imported-candidates
```

Importer kiểm tra toàn bộ SHA-256, architecture, base revision, tokenizer,
embedding 384 chiều và reference-vector numerical drift. Nó tạo thư mục
`candidate-<12 ký tự hash>` mới và từ chối overwrite. Pretrained/runtime hiện
tại không bị sửa; feature flag vẫn false.

## 8. Final locked-v8 — chỉ chạy local đúng một attempt

Chỉ sau khi review `selection.json`, export manifest, checkpoint hash, V1
scoring/calibration và thresholds đã freeze:

```bash
python3 ml-service/e5_evaluate_locked_v8.py \
  --candidate-export ml-service/artifacts-e5/imported-candidates/candidate-<hash> \
  --pretrained ml-service/artifacts-e5/pretrained \
  --locked ml-service/artifacts-e5/domain-v3/locked-v8.jsonl \
  --state ml-service/artifacts-e5/domain-v3/locked-v8-evaluation-state.json \
  --calibration ml-service/artifacts-e5/requirement-v1/calibration.json \
  --output ml-service/artifacts-e5/domain-v3/final-locked-v8 \
  --confirm-final
```

Entrypoint kiểm tra locked checksum
`622b716663c70831435fb4a007d36e19042e06cdc5a927882295354e6b937dd2`
và `evaluations=0`, rồi đánh dấu attempt đã tiêu thụ trước khi inference. Nếu
run bị ngắt, không tự ý reset state hoặc chạy lại. Không dùng kết quả để tune.

## 9. Blocker còn lại

GPU execution, T1–T3 quality, cloud throughput/VRAM và final locked-v8 metrics
đều **BLOCKED/NOT MEASURED** cho đến khi người dùng chủ động chạy notebook trên
GPU. Không có kết quả huấn luyện nào được mô phỏng trong gói này.
