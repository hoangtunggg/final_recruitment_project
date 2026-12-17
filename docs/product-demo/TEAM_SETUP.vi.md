# Hướng dẫn chạy local cho thành viên nhóm

## 1. Clone và chuẩn bị môi trường

Yêu cầu: Ubuntu/macOS/Windows WSL, Git, Docker Engine + Docker Compose v2, Python 3 và tối thiểu khoảng 6 GB RAM trống.

```bash
git clone https://github.com/hoangtunggg/final_recruitment_project.git
cd final_recruitment_project
```

Repository **không chứa secrets hoặc model weights**. Không commit `.env`, CV thật,
`model.safetensors` hay các thư mục `artifacts-e5` vào GitHub.

## 2. Nhận bộ artifact được duyệt

Nhận artifact từ kho nội bộ/trao đổi bảo mật của nhóm, rồi đặt đúng các file sau:

```text
ml-service/artifacts-e5/pretrained/model.safetensors
ml-service/artifacts-e5/pretrained/tokenizer.json
ml-service/artifacts-e5/pretrained/       # các file tokenizer/config đi kèm
ml-service/artifacts-e5/final-candidate/calibration.json
ml-service/artifacts-e5/final-candidate/release-candidate-manifest.json
ml-service/artifacts-e5/domain-v3/locked-v8-evaluation-state.json
```

Các checksum RC1 hiện hành:

| File | SHA-256 |
|---|---|
| `model.safetensors` | `1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477` |
| `tokenizer.json` | `0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39` |
| `calibration.json` | `66236cc921251d6a9957aff7bdffb884ac7f53b365f17d9d867d593ee07e6f63` |
| `release-candidate-manifest.json` | `7059a87bce5355847d15ff6802e9babcec4ac3c00077e4c2814d83d8157c4c9b` |

Kiểm tra trước khi khởi động:

```bash
python3 scripts/verify-product-invariants.py
```

Lệnh phải xác nhận `locked_state=COMPLETE`, `evaluations=1` và
`production_matching_enabled=false`. Nếu thiếu artifact hoặc checksum sai, dừng lại;
không tải model từ Hugging Face và không thay bằng checkpoint khác.

## 3. Khởi động demo

```bash
bash scripts/product-demo.sh start
```

Script tự tạo `.env.product-demo.local` với quyền hạn chế, tạo secrets local và build
image matching dùng PyTorch CPU. Không cần GPU; model được nạp offline từ thư mục
`pretrained`. Mở:

- Frontend: http://localhost:5173
- API gateway health: http://localhost:8088/health

Tài khoản demo là fictional và được ghi trong
[`README.vi.md`](README.vi.md). Không dùng dữ liệu cá nhân thật.

## 4. Kiểm tra và dừng

```bash
python3 scripts/test-product-api.py
npm run build
bash scripts/product-demo.sh ps
bash scripts/product-demo.sh logs --tail=30 matching-service
bash scripts/product-demo.sh stop
```

`stop` giữ lại named volumes. Không dùng `down -v`, `docker system prune` hoặc xóa
database nếu muốn giữ dữ liệu demo.

## 5. Ghi chú vận hành

- `CVJD_MATCHING_ENABLED=false` luôn được giữ cho production; product demo có guard
  riêng và chỉ dùng fixture hư cấu local.
- Điểm matching là chỉ số nghiên cứu, không phải xác suất tuyển dụng và không được
  dùng để tự động loại ứng viên.
- Khi cập nhật code, chạy lại `verify-product-invariants.py` trước khi khởi động.
- Nếu cần phân phối artifact, dùng kho nội bộ có quyền truy cập và checksum; không
  đưa weights hoặc secrets vào commit GitHub.
