# E5 từ dữ liệu đến điểm đối sánh

Đọc cùng `01-Nam-vung-he-thong.md`. Các con số dưới đây lấy từ `ml-service/artifacts-e5/thesis-t2/evaluation_summary.json`, `training_report.md`, mã `e5_*.py` và báo cáo Kaggle lưu cục bộ. Không sử dụng dữ liệu trong thư mục simulation để trả lời câu hỏi kết quả thực nghiệm.

## 1. Giải thích mô hình bằng lời của mình

E5 mã hóa văn bản thành vector. Hai đoạn có quan hệ ngữ nghĩa phù hợp được kỳ vọng có cosine cao hơn hai đoạn không phù hợp. Đây là encoder dùng cho so sánh và truy hồi. Nó không tự sinh nhận xét như một chatbot. Các nhận xét trên UI được tạo từ cấu trúc bằng chứng và quy tắc của hệ thống.

Multilingual E5 Small dùng encoder Transformer với hidden size 384. Mã nguồn tải bằng `AutoModel` và `AutoTokenizer`, dùng trọng số safetensors, `local_files_only=True` và `trust_remote_code=False`. Revision T0 được pin là `614241f622f53c4eeff9890bdc4f31cfecc418b3`. Nêu revision và hash giúp chứng minh đang so sánh cùng một bản pretrained.

Một mô hình mã hóa cả query và passage bằng cùng bộ trọng số. Đây là cách dùng bi-encoder, có thể tính embedding độc lập. Cross-encoder đưa cả hai văn bản vào một lần forward để học tương tác token chi tiết hơn, thường khó tận dụng cache độc lập khi so sánh nhiều cặp. Đề tài chọn cách mã hóa độc lập để phù hợp CPU và truy hồi bằng chứng.

## 2. Bản đồ file E5 cần mở được

| File | Mục đích |
|---|---|
| `prepare_dataset.py`, `augment_training.py` | Chuẩn bị dữ liệu ban đầu và biến thể được dựng có kiểm soát. |
| `e5_prepare_data.py` | Tổ chức dữ liệu, chia nhóm và ghi audit. |
| `e5_prepare_domain_package.py` | Tạo bộ ba tài liệu/yêu cầu và manifest. Có mã cho đóng băng holdout, không chạy lại để ôn tập. |
| `e5_train.py` | Chọn mẫu, tokenization, LoRA, loss, train, resume, merge và manifest. |
| `e5_model.py` | Xác minh artifact, nạp encoder, chunking, encode, pooling, normalization và cache embedding. |
| `e5_requirements.py` | Tách yêu cầu/đoạn CV, cosine matrix, top-k và điểm bằng chứng. |
| `e5_constraints.py` | Vai trò, cấp bậc, kinh nghiệm và điều kiện hard contradiction. |
| `e5_server.py` | Tổng hợp score, giới hạn điểm và output giải thích. |
| `e5_evaluate.py` | Tính và xuất điểm cùng dự đoán per-case. |
| `e5_metrics_v2.py` | Định nghĩa classification, ranking, Spearman và tie handling. |
| `e5_build_portable_package.py`, `e5_verify_portable.py` | Đóng gói và kiểm tra tập chạy GPU. |
| `e5_bootstrap_portable.py` | Chuẩn bị dependency môi trường portable. |
| `e5_export_results.py`, `e5_import_candidate.py` | Xuất/nhập kết quả và kiểm tra model. |
| `notebooks/e5_domain_training_kaggle_one_cell.ipynb` | Điểm bắt đầu workflow Kaggle. Đọc cell để hiểu đường đi, không chạy lại trong buổi bảo vệ. |
| `artifacts-e5/kaggle-results/run-002/development/stage-5/` | Dự đoán đã lưu sau 5 epoch. |
| `artifacts-e5/kaggle-results/run-002/checkpoints/T2/` | Model gộp cuối sau 10 epoch, metadata và training state. |
| `artifacts-e5/final-candidate/calibration.json` | Trọng số thành phần, ngưỡng, cap. |
| `scripts/e5-demo.py`, `scripts/e5-assets.json` | Tải gói inference GitHub và kiểm tra hash từng file. |
| `artifacts-e5/thesis-t2/scripts/` | Phân tích cached predictions, đo bộ ba CPU và vẽ hình. |

Mô hình không học khi ứng viên nhấn Phân tích. Training chạy trước trên Kaggle, inference tải trọng số đã có và chỉ tính forward. CPU inference và GPU training là hai giai đoạn khác nhau.

## 3. Tokenization, attention, pooling

Ví dụ yêu cầu là “Python”. Hệ thống gửi `query: Python`. Đoạn CV được gửi dạng `passage: Built APIs using Python`. Tokenizer chuyển văn bản thành input IDs và attention mask. Mask đánh dấu vị trí token hợp lệ, tách chúng khỏi padding của batch.

Transformer dùng self-attention để mỗi token nhận thông tin từ các token khác trong cùng đầu vào. Encoder cho tensor hidden state có dạng batch × sequence × 384. Hệ thống tính mean pooling có mask để loại padding, sau đó chuẩn hóa L2. Đầu ra có dạng batch × 384.

```text
v = tổng(h_i × mask_i) / tổng(mask_i)
z = v / ||v||₂
cos(q,p) = q·p / (||q||₂ ||p||₂)
```

Với vector đã chuẩn hóa, dot product chính là cosine. Không được hiểu 0,85 cosine là 85% xác suất tuyển dụng. Đó là độ tương đồng theo không gian vector của model.

Inference giới hạn 512 token mỗi đầu vào. Document embedding chia đoạn và chọn các phần theo chiến lược có giới hạn, tối đa 4 phần cho CV và 3 cho JD trong similarity. Requirement retrieval dùng đoạn bằng chứng riêng, tối đa 96. Training dùng max length 192, có head–tail truncation để giữ cả đầu và cuối. Độ dài training khác inference cần được nêu như một lựa chọn tài nguyên có thể gây lệch phân phối.

## 4. Dữ liệu và nhãn

Nguồn gốc được ghi trong `ml-service/DATASET.md`, tập synthetic candidate-matching của michaelozon, revision `178ab864dcad9910c5670d43e4bdbbb901a11f18`. Các hồ sơ và job là tổng hợp, positive gốc dựa trên quy tắc overlap kỹ năng. Các biến thể học-only, phủ định, nhồi từ khóa và lệch cấp bậc cũng do pipeline tạo có kiểm soát.

Không có cơ sở gọi các nhãn này là quyết định tuyển dụng của chuyên gia. Phân biệt provenance dữ liệu, quyền sử dụng và chất lượng nhãn. Có giấy phép không có nghĩa dữ liệu đại diện cho thị trường thực.

| Thành phần run-002 | Số lượng |
|---|---:|
| Cặp train ở cấp tài liệu nguồn | 1.152 ca, 128 nhóm JD |
| Cặp development | 576 ca, 64 nhóm JD |
| Nhãn dương / âm development | 280 / 296 |
| Bộ ba document-train | 128 |
| Bộ ba requirement-train có sẵn | 488 |
| Bộ ba T2 được sampler thực sự chọn | 128 |
| Bộ ba requirement-dev có sẵn | 253 |
| Bộ ba dùng đo validation loss T2 | 64 |

Chia theo nhóm JD giữ những ca có cùng JD trong một phía để tránh học cùng job rồi đánh giá trên biến thể gần giống. Việc tách nhóm JD không tự chứng minh đã tách cả template, danh tính CV và ngữ nghĩa gần trùng. Đó là giới hạn cần báo cáo.

Sampler của script hiện tại chọn một bộ ba xác định cho mỗi source group rồi shuffle cùng danh sách qua các epoch. Shuffle không tạo dữ liệu mới. 1.280 lần thấy mẫu qua 10 epoch không có nghĩa 1.280 mẫu duy nhất hoặc đã dùng đủ 488 bộ ba. Hướng phát triển là luân phiên có kiểm soát và ghi coverage từng requirement.

## 5. T0, T1, T2, T3 thực sự khác nhau ở đâu?

| Mô hình | Đầu vào huấn luyện | Mục đích |
|---|---|---|
| T0 | Không tinh chỉnh | Baseline pretrained. |
| T1 | JD, CV dương, CV âm | Học mức độ phù hợp toàn tài liệu. |
| T2 | Yêu cầu, bằng chứng dương, bằng chứng âm | Học lựa chọn bằng chứng. |
| T3 | Kết hợp hai loại bộ ba | Học chung hai tác vụ. |

T3 trong run-002 thực tế chọn 94 document và 34 requirement trong 128 mẫu. Không mô tả sampler thực tế như một tỷ lệ cân bằng 50/50. Sự mất cân bằng là một giả thuyết giải thích, cần thí nghiệm tách biến để kết luận nguyên nhân.

Hard negative là ví dụ dễ nhầm với positive theo từ khóa hoặc ngữ nghĩa nhưng nhãn thấp hơn. Ví dụ đang học Python và đã triển khai sản phẩm bằng Python. Negative đã dựng có kiểm soát khác dynamic hard negative mining, tức liên tục dùng model tìm mẫu khó. Không khẳng định pipeline cũ đã thực hiện mining động.

## 6. LoRA và tối ưu

LoRA biểu diễn cập nhật một ma trận W bằng tích hai ma trận hạng thấp. Có thể trình bày W' = W + (alpha/r)BA. W pretrained được giữ nguyên trong bước cập nhật, chỉ các tham số adapter học gradient. r điều khiển số chiều hạng thấp, alpha điều chỉnh quy mô cập nhật, dropout hỗ trợ giảm phụ thuộc vào một số biểu diễn.

T2 dùng r=8, alpha=16, dropout=0,05 cho query/value. Encoder nền có 117.653.760 tham số. Adapter có 147.456 tham số, khoảng 0,1252% tổng số khi train. Sau merge, model trở lại cấu trúc encoder, không còn cần adapter riêng khi forward. Số tham số cập nhật nhỏ không có nghĩa inference nhanh hơn 99,87%.

Loss dùng margin ranking theo bộ ba, L=max(0,0,12−cos(q,p)+cos(q,n)). Nếu positive hơn negative ít nhất 0,12 thì loss của bộ ba bằng 0. Nó không phải cross-entropy phân loại CV toàn văn. Đổi loss sẽ là thí nghiệm mới, không thể gọi softplus temperature trong gói đề xuất là loss của run-002 đã thực hiện.

| Cấu hình | Giá trị đã thực hiện |
|---|---|
| Optimizer / LR | AdamW / 0,0001 |
| Batch size / accumulation | 8 / 2 |
| Seed | 42 |
| Training max length | 192 |
| Thiết bị | Một Tesla T4, FP16 |
| Số epoch | 5 rồi tiếp tục tới 10 |
| Microsteps mỗi epoch | 128/8 = 16 |
| Optimizer steps mỗi epoch | 16/2 = 8 |
| Tổng optimizer steps | 40 ở epoch 5, 80 ở epoch 10 |

Batch hiệu dụng ở cấu hình một GPU là 16 bộ ba. Mỗi bộ ba phải mã hóa ba đầu vào. Gradient accumulation chia loss trước backward và chỉ cập nhật sau đủ số microbatch. Nó tiết kiệm bộ nhớ activation mỗi forward, không hoàn toàn giống batch lớn nếu có dropout và khác biệt số học.

FP16 dùng GradScaler để giảm vấn đề gradient quá nhỏ. Trước gradient clipping phải unscale. Script kiểm tra loss finite và gradient norm finite để dừng khi có NaN/Inf. Tesla T4 dùng FP16 trong thí nghiệm. Không suy luận BF16 native chỉ từ một cờ tự báo nếu phần cứng và khả năng thực thi không được kiểm chứng.

Resume lưu optimizer, scaler, tham số trainable, lịch sử, next_epoch và trạng thái RNG Python/Torch/CUDA. Script so sánh signature cấu hình trước khi resume. Scheduler ở kết quả hiện có là null. Không nói đã dùng cosine scheduler. Torch training state là dạng pickle có thể thực thi khi load không an toàn, chỉ nạp checkpoint tin cậy.

## 7. Công thức inference phải tính tay được

Với mỗi yêu cầu, retrieval chọn tối đa ba cosine lớn nhất. Điểm ngữ nghĩa là trung bình có trọng số 1, 0,35, 0,15. Bộ kiểm tra điều chỉnh theo trạng thái matched ×1, partial ×0,55, unverified ×0,35, contradicted ×0. Điểm yêu cầu R tổng hợp các điểm điều chỉnh, trọng số yêu cầu ưu tiên 0,5 và thông thường 1.

Điểm quy tắc K là tỷ lệ kỹ năng bắt buộc matched. Khi đủ thành phần, H=0,6R+0,4K. Global neural và constraint score có trọng số 0 trong cấu hình này. Constraint engine vẫn ảnh hưởng qua cap.

Ví dụ R=0,8 và 3/4 kỹ năng bắt buộc matched → K=0,75 → H=0,78 → UI 78,0/100. Nếu có phủ định kỹ năng bắt buộc, cap đưa H xuống tối đa 0,49. Nếu thỏa hard experience contradiction, cap xuống 0,35. Khi cả hai áp dụng, cap thấp hơn thắng.

Ngưỡng phân loại 0,4216027202606201 dùng trong thực nghiệm. Vì 0,49 cao hơn ngưỡng này, cap mâu thuẫn 0,49 không bảo đảm dự đoán thành âm. Đây là lý do phải xét tương tác scoring và threshold, không chỉ nói “có cap thì chắc chắn loại”. Cap kinh nghiệm 0,35 thấp hơn ngưỡng sẽ đưa trường hợp đó về phía âm.

Hard cap 0,35 chỉ áp dụng khi có giới hạn kinh nghiệm rõ, cấp bậc yêu cầu xác định và role similarity ≥0,5. Nó không áp dụng cho mọi trường hợp thiếu kỹ năng hay mọi chênh lệch số năm. Unverified nghĩa chưa đủ bằng chứng, không khẳng định thiếu năng lực.

## 8. Chỉ số và cách tính

TP là positive dự đoán positive. TN là negative dự đoán negative. FP là negative bị nhận positive, FN là positive bị nhận negative.

```text
Precision = TP/(TP+FP)
Recall = TP/(TP+FN)
Positive F1 = 2TP/(2TP+FP+FN)
Negative F1 = 2TN/(2TN+FP+FN)
Macro F1 = (Positive F1+Negative F1)/2
Accuracy = (TP+TN)/N
FPR = FP/(FP+TN)
FNR = FN/(FN+TP)
```

Macro F1 cho hai lớp trọng số bằng nhau. Accuracy có thể giống nhau dù phân bố FP/FN khác. NDCG dùng nhãn grade, khác nhãn nhị phân label. Trong evaluator V2, gain là grade tuyến tính, DCG được giảm theo log2 vị trí, xử lý tie rồi trung bình NDCG theo nhóm JD. Không tự thay sang gain 2^grade−1 khi giải thích kết quả hiện có.

Pairwise V2 chỉ xét hai hồ sơ có grade khác nhau trong cùng nhóm. Đúng thứ tự được 1, hòa điểm được 0,5, sai được 0. Spearman đo tương quan thứ hạng, có average ranks cho tie. Nếu nhãn hoặc điểm hằng, tương quan không xác định và trả None, không tùy ý chuyển thành 0. ROC-AUC đánh giá score liên tục trên nhiều ngưỡng, không đồng nhất với Accuracy. PR-AUC trong phân tích dùng tích phân hình thang, không tự gọi là Average Precision.

## 9. Những kết quả phải nhớ chính xác

| Mô hình | Hybrid gốc Macro F1 | Hybrid + hard cap | FP/FN sau cap |
|---|---:|---:|---|
| T0 | 0,897048 | 0,925206 | 42/1 |
| T1 epoch 5 | 0,885016 | 0,913110 | 42/8 |
| T2 epoch 5 | 0,896995 | 0,925183 | 43/0 |
| T3 epoch 5 | 0,891891 | 0,920022 | 42/4 |
| T2 epoch 10 | 0,879860 | 0,907924 | 42/11 |

T0 TP/TN=279/254, T2 epoch 5=280/253. Cả hai đúng 533/576, Accuracy=0,925347. T2 epoch 5 có Recall=1 trên development, Precision=0,866873. Không dùng Recall đó để bảo đảm không bỏ sót người thật.

Delta Macro F1 T2 epoch 5 trừ T0 sau cap là −0,00235 điểm phần trăm. Bootstrap nhóm 5.000 lần cho khoảng 95% [−0,526; +0,518] điểm phần trăm. Chưa chứng minh vượt T0. Một phép chia threshold calibration theo nhóm không đủ kết luận, 30 cách chia cho delta trung bình +0,610 điểm, chỉ 5/30 lần đạt +1 điểm. Development được dùng nhiều lần nên các kết quả vẫn mang tính thăm dò.

Retrieval epoch 10 dùng 253 bộ ba. T0 thắng 76, T2 thắng 248, mỗi model hòa 1. Tính (wins+0,5×ties)/253 được 30,24% và 98,22%. Đây là chọn giữa hai đoạn theo nhãn yếu, chưa phải Recall@k trên kho lớn. Checkpoint epoch 5 chỉ lưu dự đoán, không có trọng số trong gói hiện có để tự đo cùng phép retrieval đó.

## 10. Năm hình cho bảo vệ

| Hình | Nói gì trong 20–30 giây | Câu hỏi tiếp theo cần chuẩn bị |
|---|---|---|
| F01 | T2 học giảm triplet loss qua 10 epoch. | Vì sao loss tốt nhất ở 10 nhưng matching giảm? Objective và tác vụ đầu cuối khác nhau, mẫu hạn chế, khả năng overfit tín hiệu mẫu câu. |
| F02 | T2 tốt nhất trong T1–T3 ở mốc 5, Macro F1 gần T0. | Vì sao chọn T2? Chọn làm hướng nghiên cứu, chưa thay T0 trong runtime. |
| F10 | Retrieval T2 epoch 10 tốt trong phép thử hai đoạn. | Khác epoch, nhãn yếu, lặp mẫu, chưa đo truy hồi mở. |
| F07 | T2 đổi một FN thành TP và thêm một FP. | Có bằng chứng nghiệp vụ chấp nhận đánh đổi? Chưa có nghiên cứu chi phí thực, nên chỉ mô tả. |
| F06 | Hybrid và hard cap đóng góp rõ vào điểm toàn hệ thống. | Fine-tuning đóng góp bao nhiêu? So encoder cùng cột, không gán +2,82 điểm của cap cho LoRA. |

## 11. Cách bảo vệ quyết định mà không phóng đại

“Trong các cấu hình tinh chỉnh được khảo sát, T2 là hướng phù hợp nhất để tiếp tục nghiên cứu bằng chứng cấp yêu cầu. Nó giữ hiệu năng phân loại gần T0 tại epoch 5 và thể hiện tiềm năng truy hồi tại epoch 10. T0 vẫn được chọn cho runtime vì chưa có bằng chứng T2 thắng ổn định về Macro F1. Đóng góp của đồ án gồm triển khai pipeline truy hồi bằng chứng, tích hợp quyền truy cập với các luồng tuyển dụng, xây dựng phép đánh giá và phân tích rõ tác động của quy tắc so với encoder.”

Một kết quả âm vẫn có giá trị nếu giao thức đúng, nguyên nhân được phân tích và phạm vi kết luận rõ. Không dùng mức 94,27% trong hình mô phỏng để mô tả thực nghiệm. Trọng số và dữ liệu phải cho phép tái lập con số trong lời trình bày.
