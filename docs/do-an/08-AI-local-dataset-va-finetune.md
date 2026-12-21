# Model AI local — nguồn dữ liệu, xử lý và fine-tuning

Phần này giải thích AI trong hệ thống web và phân biệt nơi lưu các loại dữ liệu. Căn cứ là `ml-service/DATASET.md`, mã E5 và các báo cáo development lưu cục bộ. Những thông tin nguồn/license bên dưới được tài liệu provenance của repo ghi nhận, chưa phải lần thẩm định upstream mới trong lượt này.

## 1. Model local đã dùng là gì?

Model mặc định của demo là **intfloat/multilingual-e5-small pretrained, T0**. Nó là Transformer encoder đa ngôn ngữ, cho embedding 384 chiều. Revision được pin là 614241f622f53c4eeff9890bdc4f31cfecc418b3. Bộ trọng số model.safetensors khoảng 449 MiB, tổng thư mục pretrained khoảng 471 MiB ở lần kiểm tra trước.

Local nghĩa là CV/JD được mã hóa trong container trên máy chạy. Không gửi CV tới Hugging Face để suy luận. Model được tải trước qua GitHub Releases và nạp bằng local_files_only. `requirements.txt` matching pin PyTorch CPU, Docker demo dùng hai Torch threads. Train LoRA lại dùng GPU T4 trên Kaggle, là giai đoạn riêng.

Trên host, T0 nằm tại `ml-service/artifacts-e5/pretrained/`. Trong container demo, E5_MODEL_DIR trỏ `/workspace/ml-service/artifacts-e5/pretrained`. Calibration nằm tại `ml-service/artifacts-e5/final-candidate/calibration.json`. Các mount chỉ đọc giúp container không ghi đè trọng số nguồn trong quá trình suy luận.

E5 không sinh câu chữ tự do. Output giải thích dựa vào đoạn văn đã truy hồi, trạng thái quy tắc và code tạo cấu trúc JSON. Không nên mô tả mọi nhận xét trên web là do một LLM sinh.

## 2. Tệp model có ý nghĩa gì?

| Tệp | Nội dung | Dùng khi nào |
|---|---|---|
| model.safetensors | Tensor tham số encoder | AutoModel nạp trọng số |
| config.json | Kiến trúc, hidden size, số tầng, vocab size | Tạo cấu trúc model phù hợp |
| tokenizer.json | Bộ tách văn bản thành token IDs | AutoTokenizer |
| tokenizer_config.json, special_tokens_map.json | Quy tắc và special tokens | Tokenization nhất quán |
| sentencepiece.bpe.model | Tài nguyên tokenizer tương ứng khi cần | Tương thích quá trình tách token |
| README.md của pretrained | Model card, thông tin nguồn | Provenance/attribution |
| calibration.json | Weights, threshold, các cap | Chấm điểm sau embedding |
| artifact_manifest.json ở checkpoint | Model/tokenizer hash, cấu hình train, history | Kiểm tra và tái lập checkpoint |
| training_state.pt | Tham số trainable, optimizer/scaler/RNG, next epoch | Resume huấn luyện, không cần cho inference đã merge |

Model files không được lưu vào bảng SQL. Database chỉ lưu phiên bản/metadata model cùng embedding/kết quả. File calibration cũng không phải tham số LoRA. Thay calibration có thể đổi dự đoán dù trọng số encoder giữ nguyên.

## 3. Dataset AI lấy ở đâu?

Theo DATASET.md, nguồn gốc là [michaelozon/candidate-matching-synthetic](https://huggingface.co/datasets/michaelozon/candidate-matching-synthetic), revision 178ab864dcad9910c5670d43e4bdbbb901a11f18. Tài liệu nguồn được repo ghi nhận mô tả 10.000 CV, 2.500 job và 2.500 danh sách liên quan, sinh bằng Qwen 2.5. Card được ghi nhận khai báo MIT. Các quyền thượng nguồn và mức đại diện thực tế vẫn có giới hạn kiểm chứng.

Ba tệp gốc là resumes.parquet, jobs.parquet và matches.parquet. Parquet lưu dạng cột để đọc/xử lý dữ liệu. Chúng không phải bảng PostgreSQL mà web truy vấn trực tiếp. Các positive gốc dựa trên ngưỡng overlap kỹ năng bắt buộc 60%, không phải quyết định tuyển dụng của người đánh giá độc lập.

Không coi toàn bộ số lượng nguồn là số đã dùng để train T2. Phải đi qua các bước chọn mẫu và tạo bộ ba.

## 4. Đường đi của dữ liệu qua pipeline

```text
Nguồn Hugging Face đã pin revision
  → resumes/jobs/matches Parquet
  → prepare_dataset.py: 4.500 cặp từ 1.500 JD được giữ lại
  → build_v3_dataset.py: 13.500 cặp có nhãn/grade và tình huống
  → e5_prepare_data.py: chọn theo nhóm JD và tạo train/dev
  → 1.152 cặp train / 128 JD, 576 cặp dev / 64 JD
  → e5_prepare_domain_package.py: bộ ba document/requirement/multitask
  → e5_train.py: sampler chọn các bộ ba thực train
  → checkpoint + metadata + predictions development
```

Đây là đường lineage rút gọn để hiểu dữ liệu E5. Repo có nhiều thử nghiệm lịch sử và tập augmentation khác. Ví dụ augment_training.py tạo 11.496 cặp cho một giai đoạn, còn dòng v3 graded được giữ có 13.500. Hai con số không mâu thuẫn nếu nói rõ chúng thuộc hai artifact/pipeline khác nhau.

prepare_dataset.py tạo các cặp positive và negative có quy tắc. build_v3_dataset thêm biến thể như học-only, phủ định, nhồi từ khóa, alias, dự án song ngữ, cấp bậc và văn bản dài. Nhãn grade hỗ trợ xếp hạng, label hỗ trợ phân loại. Không dùng “không có trong danh sách match” như bằng chứng chắc chắn negative cho mọi cặp không biết.

## 5. Một dòng dữ liệu trông như thế nào?

Một cặp cấp tài liệu chứa các trường cv, jd, label, grade, cv_group, jd_group, source_id và label_kind. JSONL nghĩa là mỗi dòng chứa một JSON record. Có thể stream đọc từng dòng mà không nạp toàn bộ một tệp lớn.

Một bộ ba requirement có id, source_group, task, anchor, positive, negative, negative_status, anchor_prefix và evidence_prefix. Anchor là yêu cầu, positive là đoạn có bằng chứng matched, negative là đoạn được quy tắc đánh dấu contradicted/partial/unverified. Không đổi ý nghĩa một trường negative_status thành kết luận về năng lực thật của con người.

Ví dụ minh họa tự tạo cho việc đọc cấu trúc, không phải bản ghi nguồn.

```json
{
  "task": "requirement",
  "anchor": "Python",
  "positive": "Built an API using Python.",
  "negative": "Learning Python; no practical project experience.",
  "negative_status": "partial",
  "anchor_prefix": "query: ",
  "evidence_prefix": "passage: "
}
```

## 6. Tách nhóm và số mẫu thực train

| Tập/mẫu | Available | Được chọn trong trial T2 run-002 |
|---|---:|---:|
| Train document source | 1.152 cặp / 128 nhóm | Dùng để xây bộ ba |
| Requirement train | 488 bộ ba / 128 nhóm | 128 bộ ba / 128 nhóm |
| Requirement validation | 253 bộ ba / 64 nhóm | 64 bộ ba đo loss |
| Development cuối | 576 cặp / 64 nhóm | Chấm đủ 576 cặp |

Train và dev tách theo JD để các biến thể cùng công việc không rải sang hai phía. Sampler e5_train chọn một ví dụ mỗi source group rồi shuffle. Shuffle thứ tự không làm model dùng hết 488 ví dụ hoặc tạo thêm dữ liệu mới. 10 epoch có thể thấy 1.280 lượt ví dụ nhưng chỉ 128 ví dụ duy nhất được chọn cho trial đó.

Những tập development và bộ ba được dựng bằng quy tắc có thể lặp mẫu câu và có nhãn chưa nhất quán. Đã thấy một bộ ba trùng hai phía ở mỗi split trong audit trước. Giới hạn này cần giữ trong giải thích kết quả, không sửa tùy ý nhãn dev để làm đẹp số đo.

## 7. Fine-tune T2 diễn ra thế nào?

1. Nạp pretrained T0, tokenizer cùng revision và kiểm hash.
2. Thêm LoRA vào query/value linear layers, rank 8, alpha 16, dropout 0,05. Chỉ adapter được cập nhật.
3. Tokenize ba đầu vào với prefix E5, max length 192. Nếu vượt giới hạn, head–tail giữ phần đầu và cuối.
4. Forward ba đầu vào, masked mean pooling rồi L2 normalization.
5. Tính cosine positive/negative và margin ranking loss.
6. Backward, gradient accumulation hai microbatch, kiểm loss/gradient hữu hạn, clipping, AdamW step.
7. Đo validation loss, lưu history và training_state, chọn tham số tốt theo tiêu chí script.
8. Merge adapter vào encoder, kiểm drift, save model/tokenizer/manifest rồi evaluate/export.

```text
L = max(0, margin − cos(anchor, positive) + cos(anchor, negative))
margin = 0,12
```

Batch 8, tích lũy 2, LR=0,0001 và seed 42. Một epoch có 16 microbatch và 8 optimizer steps. Sau 5 epoch là 40 cập nhật, sau 10 là 80. FP16 trên một T4 dùng scaler. Model merge giữ khoảng 117,65 triệu tham số encoder nhưng train chỉ cập nhật 147.456 tham số LoRA.

Resume không chỉ tải file model. Cần tham số adapter, optimizer, scaler, RNG và mốc epoch tương thích signature. Scheduler ghi null trong kết quả này. Gói inference GitHub không có training_state.pt, nên dùng gói đó không đủ tiếp tục optimizer như lúc train.

## 8. Một request web được E5 xử lý ra sao?

product_demo lấy CV theo quyền → decode bytes → extract PDF/DOCX → chuẩn hóa text → e5_server.analyze → similarity toàn văn + requirement_match + constraint_evidence → kết hợp scoring → trả JSON có evidence.

Requirement_match tách JD thành yêu cầu và CV thành các đoạn. Model encode query/passage thành vector 384 chiều. Cosine matrix xếp tối đa ba đoạn cho mỗi yêu cầu. Bộ validator kiểm ngữ cảnh để tránh coi mọi câu có cùng kỹ năng là đáp ứng.

Với đủ thành phần, H=0,6×requirement+0,4×rule. Bộ rule là tỷ lệ kỹ năng bắt buộc matched. Trạng thái unverified khác với phủ định rõ ràng. Cap 0,49 dùng cho phủ định kỹ năng, cap 0,35 cho hard experience contradiction theo điều kiện trong code. Chỉ số được nhân 100 để hiển thị và không phải xác suất tuyển dụng.

Sau đó demo lưu vector toàn văn ở e5_embeddings và result ở match_results, còn marker Redis có TTL một giờ. Chi tiết khóa và schema ở tài liệu 07. Model không được train tiếp từ request web và CV người dùng không tự được thêm vào dataset.

## 9. Lưu trên nền tảng nào?

| Giai đoạn | Nền tảng/định dạng | Có nằm trong DB sản phẩm không? |
|---|---|---|
| Dữ liệu nguồn | Hugging Face Parquet, revision pin | Không mặc định |
| Tập đã xử lý | File JSONL + manifest/hash trên workspace | Không |
| Thực nghiệm GPU | Kaggle input/working, notebook, package | Không |
| Checkpoint train | training_state.pt và model/tokenizer files | Không |
| Export | Archive + JSON checksums/provenance/predictions | Không |
| Phân phối inference | GitHub Releases e5-inference-v1 | Không |
| Runtime | File host bind-mount read-only vào container | Chỉ metadata registry ở DB |
| Vector từng CV/job | PostgreSQL pgvector | Có |
| Kết quả CV–JD | PostgreSQL JSONB | Có |

T0–T3 trên GitHub là các gói inference. T1–T3 là trọng số đã merge epoch 10 của run-002. Dự đoán stage-5 vẫn tồn tại trong báo cáo cục bộ nhưng gói không có trọng số epoch 5. File trong thư mục simulation có số giả định và không có checkpoint tương ứng.

## 10. Kết quả thật nên nhớ

T0 sau hard cap đạt Macro F1 0,925206, T2 epoch 5 đạt 0,925183 và epoch 10 đạt 0,907924. Trên 253 bộ ba retrieval, T0 thắng 76 lần, T2 epoch 10 thắng 248 lần và mỗi model hòa một lần, cho 30,24% và 98,22% khi tính nửa điểm cho hòa.

Fine-tune chưa chứng minh T2 vượt T0 về Macro F1 tổng thể. Cải thiện retrieval trong phép thử hai đoạn không tự chuyển thành cải thiện xếp hạng cả kho hồ sơ. T0 vẫn là runtime baseline, T2 là hướng nghiên cứu được phân tích. Phần 02 có công thức metric và khoảng tin cậy.

## 11. File nào mở khi bị hỏi?

Nguồn dữ liệu mở DATASET.md. Hỏi chia nhóm mở e5_prepare_data.py và audit/manifest. Hỏi triplet mở e5_prepare_domain_package.py. Hỏi số mẫu thật mở triplets/sample_inventory trong e5_train.py và manifest trial. Hỏi gradient mở vòng train. Hỏi model local mở E5Embedder. Hỏi điểm trên UI mở e5_server.analyze rồi component MatchEvidence. Hỏi lưu gì mở product_demo.compute và SQL ở migrations matching.

Đây là chuỗi liên kết đầy đủ từ nguồn dữ liệu, trọng số, suy luận đến dữ liệu được người dùng nhìn thấy.
