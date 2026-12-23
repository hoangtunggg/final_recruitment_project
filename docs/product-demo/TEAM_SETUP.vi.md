# Chạy HireReady với E5 trên CPU

Cần Git, Bash, Docker Compose v2 và Python 3.10 trở lên. Trên Windows dùng WSL2 và clone trong hệ thống tệp Linux để giữ nguyên LF. Để trống cổng 5173 và 8088. Cần Internet khi tải gói lần đầu và build Docker.

```bash
git clone https://github.com/hoangtunggg/final_recruitment_project.git
cd final_recruitment_project
bash scripts/product-demo.sh start
bash scripts/product-demo.sh ps
curl -fsS http://localhost:8088/health
```

Mở http://localhost:5173 rồi dùng [tài khoản và kịch bản hư cấu](README.vi.md). Script tự tạo secrets local trong `.env.product-demo.local`. Giữ file này cùng các volume khi chạy lại. Không chia sẻ secrets hoặc tải CV thật.

## Bộ model trên GitHub Releases

[Tải các gói e5-inference-v1](https://github.com/hoangtunggg/final_recruitment_project/releases/tag/e5-inference-v1). Không cần Git LFS hay tài khoản Hugging Face. Demo tự tải T0 nếu thiếu. Trọng số, tokenizer, cấu hình và thẻ model nằm trong `ml-service/artifacts-e5/pretrained`. Calibration và manifest gốc nằm trong `final-candidate` cùng cấp. Chừa khoảng 1 GiB cho việc cài T0 ngoài dung lượng Docker.

| Gói | Mục đích |
|---|---|
| e5-T0.tar | Multilingual E5 Small pretrained, mặc định trong demo |
| e5-T1.tar | LoRA cấp tài liệu |
| e5-T2.tar | LoRA cấp yêu cầu |
| e5-T3.tar | LoRA đa nhiệm |

T1–T3 là checkpoint gộp epoch 10 của run-002. Các gói này dành cho nghiên cứu và không tự đổi model của ứng dụng. Chưa có trọng số epoch 5 hay T2-Optimized trong bản phát hành. Nguồn [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3) (MIT) và [mô tả dữ liệu tổng hợp](../../ml-service/DATASET.md).

```bash
# Tùy chọn tải riêng T2 hoặc toàn bộ bốn model
python3 scripts/e5-demo.py T2
python3 scripts/e5-demo.py all
# Chỉ kiểm tra T0 đã cài, không tải
python3 scripts/e5-demo.py --offline T0
bash scripts/product-demo.sh logs --tail=30 matching-service
bash scripts/product-demo.sh stop
```

Script kiểm tra SHA-256 theo [danh sách file](../../scripts/e5-assets.json). Nếu sai hash, giữ bản hiện có để kiểm tra, chuyển tệp sai sang vị trí dự phòng rồi chạy lại. Các checkpoint nghiên cứu nằm ở `ml-service/artifacts-e5/kaggle-results/run-002/checkpoints/T1`, `T2`, `T3`.

## Phạm vi kiểm tra

Demo xác minh mã chấm điểm và model theo RC1, đồng thời dùng hash riêng cho app.py và compose.microservices.yaml sau rebase. Bộ kiểm toán lịch sử verify-product-invariants.py vẫn yêu cầu mã tại thời điểm đóng băng và metadata riêng. Không sao chép trạng thái benchmark sang máy chạy demo. Không có dữ liệu benchmark, dự đoán, trạng thái optimizer hay khóa truy cập trong gói. Production giữ CVJD_MATCHING_ENABLED=false.
