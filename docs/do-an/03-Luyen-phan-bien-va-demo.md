# Luyện phản biện và trình diễn HireReady

Phần này có 52 câu cho web tuyển dụng và E5. Tài liệu 04 bổ sung các câu 53–64 cho phỏng vấn/CV Studio, cùng tài liệu 00 bao quát toàn repo microservices. Mỗi câu trả lời là khung nói, cần luyện nói lại bằng lời của mình và mở được mã liên quan.

## 1. Cách trả lời có căn cứ

Trả lời trực tiếp câu hỏi trong một câu. Sau đó nêu cơ chế trong code, dẫn một ví dụ và kết thúc bằng giới hạn nếu có. Khi chưa đo, nói “em chưa đo phần đó” rồi đề xuất phép đo. Không đoán một con số chỉ để câu trả lời trông đầy đủ.

Ví dụ với câu “Hệ thống xử lý 1.000 người cùng lúc được không?” — “Hiện em chưa kiểm chứng mức tải đó. Demo giới hạn inference CPU và có timeout. Để xác nhận, em sẽ chạy bài tải theo số người dùng, tách cached và uncached, đo throughput, p95, tỷ lệ lỗi và RAM rồi tìm nút thắt.”

## 2. Câu hỏi về web và kiến trúc

**1. Vì sao có nhiều cấu hình microservices?** Cấu hình cơ sở khai báo dịch vụ, override điều chỉnh theo local/team/staging/production. Demo nghiên cứu có adapter và dữ liệu riêng. Mở script start và đủ các tệp compose để xác định mã thực chạy.

**2. Vì sao dùng React?** Đề tài có nhiều giao diện dùng chung state phiên, danh sách và thành phần UI. React cho phép tách component, cập nhật giao diện theo state và dùng router cho các khu vực theo vai trò. Đây là lựa chọn hệ sinh thái, không phải bằng chứng React luôn nhanh hơn mọi phương án.

**3. SPA hoạt động thế nào?** Trình duyệt tải HTML và JavaScript ban đầu. Router chọn component theo URL, các trang gọi API để lấy dữ liệu. Reload một URL con cần máy phục vụ frontend hỗ trợ fallback phù hợp.

**4. Vì sao lazy loading?** Hoãn tải các trang quản trị/nhà tuyển dụng đến khi cần. App dùng lazy và Suspense, trang chủ được tải trực tiếp. Cần quan sát bundle thực để xác nhận mức cải thiện.

**5. Context và Query khác gì?** Context chia sẻ state ứng dụng như phiên hoặc theme. Query quản lý dữ liệu server với cache, trạng thái tải và refetch. Trong repo có cả context và các service trực tiếp, cần nói đúng luồng của trang đang mở.

**6. Gọi API ở đâu?** Các hàm trong src/services xây URL và gửi HTTP, nhưng một số component matching gọi Axios trực tiếp. Không nên nói mọi HTTP đều tập trung ở một file duy nhất.

**7. Vì sao có API_URL và API_BASE_URL?** Một giá trị là gốc server, một giá trị thêm `/api`. Dùng sai dễ thành `/api/api` hoặc mất prefix. Trong demo VITE_API_URL trỏ localhost:8088.

**8. State loading có cần thiết không?** Nó giúp tránh nhấn lặp, hiển thị tiến trình và phân biệt chưa có CV với lỗi tải CV hoặc lỗi phân tích. Mở JobMatchAnalysis để chỉ các trạng thái.

**9. Responsive được thực hiện thế nào?** Dùng lớp breakpoint và layout thích ứng trong Tailwind, kết hợp thành phần dùng chung. Có ảnh desktop/tablet/mobile đã lưu. Ảnh lịch sử không chứng minh mọi trang ở commit hiện tại đã kiểm thử lại.

**10. i18n hoạt động ra sao?** Khởi tạo ở src/main.jsx, cấu hình trong src/i18n. Component lấy t và truyền khóa namespace. Một số màn hình còn chuỗi inline Việt/Anh, đó là phần có thể chuẩn hóa thêm.

**11. Nginx làm gì?** Chuyển `/api/auth` tới identity, `/api/jobs` tới job-service, v.v. Có các giới hạn request, timeout và header. Gateway không thay kiểm tra quyền ở dịch vụ.

**12. Microservices có thực sự tách database?** Có database và user riêng theo miền trong cùng PostgreSQL container. Chưa phải hạ tầng độc lập vật lý từng service. Tách logic giảm truy cập chéo nhưng vẫn có điểm lỗi chung của máy chủ DB.

**13. REST cần hiểu gì?** GET đọc, POST tạo hoặc kích hoạt phân tích, PUT/PATCH cập nhật, DELETE xóa. Method là một phần hợp đồng, quyền và validation vẫn phải kiểm tra ở handler.

**14. CORS có phải phân quyền?** CORS là kiểm soát trình duyệt đối với việc đọc response giữa các origin. Client ngoài trình duyệt có thể gọi API, vì vậy quyền phải do auth, role và ownership quyết định.

**15. Vì sao JWT vẫn gọi identity?** Để trạng thái khóa hoặc đổi role có hiệu lực với token còn hạn. Chi phí là thêm độ trễ và phụ thuộc identity. Hiện lỗi xác minh tài khoản trả 503 để tránh cấp quyền khi thiếu thông tin.

**16. Mật khẩu lưu thế nào?** Identity dùng bcrypt hash cost 10, xác minh bằng compare. JWT dùng HS256 với thời hạn cấu hình, mặc định trong handler là 30 ngày. Secret là thông tin server. Không thể xem payload JWT là dữ liệu đã mã hóa.

**17. Chặn người dùng truy cập CV người khác ở đâu?** Dịch vụ xác minh JWT và owner. Employer chỉ xem qua đơn thuộc job sở hữu. Không lấy userId từ body làm bằng chứng người gọi. Thử đổi ID CV là tình huống test quyền đối tượng.

**18. Hai người nộp cùng lúc có bị trùng?** Với cùng user và job chưa withdrawn, unique partial index uq_active_application chặn trùng ở DB. SELECT trước INSERT chỉ hỗ trợ thông báo. Ràng buộc database là lớp xử lý race quan trọng.

**19. Nếu employer sửa job sau ứng tuyển?** Application lưu job_snapshot để giữ thông tin tại thời điểm nộp. Matching hiện lấy JD mới và hash lại. Snapshot trong đơn và đầu vào matching hiện tại phục vụ hai mục đích khác nhau.

**20. File CV nằm đâu?** MinIO lưu nội dung, PostgreSQL lưu metadata/object key và hash. Có nhánh legacy lưu bytes để tương thích. Khi download, server kiểm tra quyền trước khi trả tệp.

**21. Xóa CV có xóa tệp ngay không?** Handler chính soft-delete bằng deleted_at và phát event. Chưa nên cam kết xóa vật lý tức thì. Cần quy trình retention/cleanup và chính sách giữ CV đã nộp để giải quyết đầy đủ.

**22. Redis đóng vai trò gì?** Streams vận chuyển event. Marker cache ghi dấu kết quả, còn dữ liệu bằng chứng được lưu matching_db. Redis không thay PostgreSQL làm nguồn dữ liệu nghiệp vụ.

**23. Outbox giải quyết lỗi gì?** Ghi thay đổi và event trong cùng transaction DB. Nếu process dừng trước publish, publisher có thể đọc event chưa gửi sau đó. Nếu publish rồi transaction DB thất bại, có thể gửi lặp nên consumer cần idempotency.

**24. Có exactly-once không?** Không nên cam kết. Dùng event ID và processed_events hạn chế xử lý trùng. Phục hồi pending messages sau crash và các tình huống race phải được kiểm thử riêng.

**25. Upload object thành công nhưng INSERT lỗi thì sao?** Transaction DB không rollback MinIO. Có thể tạo tệp mồ côi. Có thể bổ sung cleanup bù hoặc upload theo trạng thái rồi dọn định kỳ.

**26. pgvector đã dùng HNSW chưa?** Migration E5 ghi rõ tìm cosine chính xác. Hiện chưa có bằng chứng nhu cầu hoặc benchmark để chọn HNSW. Ranking demo còn chấm các đơn được lấy theo job, không tìm top-k toàn kho bằng index vector.

**27. Vì sao dùng UUID?** Cho phép tạo ID phân tán và giảm phụ thuộc bộ đếm chung. UUID không thay authorization, biết hoặc đoán ID không được phép đọc dữ liệu.

**28. Docker có giữ dữ liệu sau stop không?** Named volumes giữ dữ liệu qua vòng đời container. Script stop dừng tiến trình. Xóa volume là thao tác khác, không dùng trong buổi demo.

## 3. Câu hỏi về E5 và thực nghiệm

**29. E5 trả lời câu hỏi như chatbot không?** Encoder trả embedding. Bằng chứng và nhận xét trên UI đến từ retrieval cùng bộ quy tắc và code tạo output. Không có bước gọi LLM ngoài để sinh kết luận.

**30. Tại sao 384 chiều?** Đó là hidden size của encoder Small đã chọn. Code kiểm tra config và hình dạng vector. Không phải tự tìm được số chiều tối ưu bằng một thí nghiệm trong đồ án.

**31. Vì sao phải có query và passage?** Tuân theo cách dùng encoder E5 để biểu diễn vai trò truy vấn và tài liệu. Requirement retrieval dùng yêu cầu làm query, đoạn CV làm passage. Similarity toàn tài liệu có hướng CV query và JD passage.

**32. Attention mask để làm gì?** Đánh dấu padding. Pooling chỉ trung bình các token hợp lệ. Nếu tính cả padding, vector phụ thuộc độ dài đệm trong batch.

**33. LoRA có thay kiến trúc thành model mới không?** Trong train, thêm cập nhật hạng thấp vào một số linear layers. Sau merge, W cộng cập nhật adapter, inference dùng encoder đã gộp. Đề tài dựa trên pretrained, không huấn luyện Transformer từ đầu.

**34. Vì sao rank 8?** Là cấu hình nhẹ đã được khảo sát. 147.456 tham số cập nhật giảm chi phí so full fine-tuning. Chưa có grid đủ rộng để khẳng định rank 8 tối ưu toàn cục.

**35. Loss bằng 0 có phải CV match đúng hết?** Không. Nó chỉ nói bộ ba thỏa margin trên mẫu đang đo. Mục tiêu này khác Macro F1 khi tổng hợp từng tài liệu qua rules/cap/threshold.

**36. Vì sao epoch 10 loss tốt mà Macro F1 kém?** Bộ ba ít và mẫu câu lặp có thể làm model học tốt tín hiệu đơn giản nhưng lệch phân phối score của các CV phù hợp một phần. Cần tách giả thuyết với nguyên nhân đã chứng minh. Evidence đã biết là 11 FN epoch 10 đều thuộc nhóm partial-positive.

**37. 10 epoch có phải đủ nhiều không?** Với 128 mẫu và accumulation 2, chỉ có 80 optimizer steps. Chưa thể nói “train nhiều” chỉ từ số epoch. Chất lượng dữ liệu, coverage, số cập nhật và lựa chọn checkpoint quan trọng hơn đếm epoch đơn thuần.

**38. Đã train đủ 488 yêu cầu chưa?** Không. Sampler chọn 128, một mẫu mỗi nhóm, rồi shuffle cùng tập. Đó là lý do phân biệt available, selected và examples_seen.

**39. T3 có cân bằng tác vụ không?** Bộ dữ liệu available có hai loại nhưng selected run-002 là 94 document và 34 requirement. Chưa thể quy mọi chênh lệch T3 cho đa nhiệm vì còn confound tỷ lệ lấy mẫu.

**40. Vì sao chia nhóm?** Các biến thể cùng JD có quan hệ rất gần. Chia ngẫu nhiên từng dòng dễ rò thông tin job. Tách JD giúp kiểm soát một loại leakage, vẫn cần kiểm tra template và identity.

**41. Vì sao dùng Macro F1?** Nó tính F1 cả hai lớp với trọng số bằng nhau. Recall dương cao nhưng nhiều FP vẫn làm negative F1 giảm, tránh chỉ nói một chỉ số có lợi.

**42. Hai model cùng Accuracy sao Macro F1 khác?** Accuracy chỉ phụ thuộc tổng lỗi. F1 phụ thuộc phân bố TP/TN và FP/FN. T0 và T2 cùng 43 lỗi nhưng đổi một FN thành FP nên Macro F1 khác rất nhỏ.

**43. 92,52% là độ chính xác tuyển dụng?** Đó là Macro F1 trên tập development có nhãn yếu và biến thể dựng sẵn. Không có phép suy ra độ đúng của quyết định tuyển dụng trên người thật.

**44. Có 98,22% retrieval thì vì sao không thay T0?** Đó là chọn một trong hai đoạn ở epoch 10, trong khi matching tốt nhất của T2 ở epoch 5. Chưa có checkpoint đã xác minh thắng cả hai tác vụ. Runtime cần quyết định theo tiêu chí toàn hệ thống.

**45. Vì sao T0 retrieval dưới 50%?** Nhãn phụ thuộc mức đáp ứng thực hành chứ không chỉ độ giống ngữ nghĩa, negative thường vẫn nhắc cùng kỹ năng. Chênh cosine trung bình T0 âm. Cần kiểm tra cặp và distribution để hiểu, chưa thể coi 50% là chất lượng bắt buộc của model pretrained.

**46. Hard constraints cải thiện có tính là cải thiện model không?** Là cải thiện pipeline chấm điểm. Đóng góp encoder phải so T0/T2 cùng rules, weights, threshold và dữ liệu. Ablation F06 giúp phân biệt hai nguồn tác động.

**47. Ngưỡng 0,4216 lấy ở đâu?** Từ calibration dựa trên development. Cần công khai việc chọn này. OOF giúp kiểm tra khả năng chuyển ngưỡng giữa nhóm nhưng không biến tập development đã dùng nhiều lần thành test độc lập.

**48. Bootstrap theo nhóm làm gì?** Lấy lại các JD cùng toàn bộ ca của chúng, dùng cùng mẫu lại cho hai model và tính delta. Tránh giả sử mọi dòng độc lập. Khoảng delta chứa 0 thì chưa đủ bằng chứng thắng.

**49. Recall 100% có đáng tin không?** Đúng với 280 ca dương đã đo. Cần dữ liệu đại diện hơn và khoảng bất định để nói về người dùng mới. Không bảo đảm không bỏ sót ngoài development.

**50. Con số 94,27% trên hình cải tiến ở đâu?** Là kịch bản mô phỏng giả sử 32 FP và 1 FN. Không có checkpoint cho con số đó. Hình nằm trong simulation, không dùng để trình bày kết quả huấn luyện.

**51. Nhóm tự làm phần nào?** Nêu đúng phần mình thực hiện và lịch sử công việc của nhóm. Có thể chỉ các hạng mục đã tồn tại trong repo như integration web, scorer bằng chứng, pipeline LoRA, evaluator và test. Không nhận quyền tác giả pretrained hoặc việc của thành viên khác.

**52. Cần làm gì tiếp để chọn T2?** Chuẩn hóa nhãn, xử lý negative mâu thuẫn, luân phiên coverage, chọn checkpoint bằng validation nội bộ, giữ development cho so sánh và đo cả retrieval lẫn classification cùng checkpoint. Chỉ triển khai khi có bằng chứng ổn định và kiểm thử quyền/hiệu năng tương ứng.

## 4. Kịch bản trình bày 12 phút

| Thời gian | Nội dung | Bằng chứng nên mở |
|---|---|---|
| 0–1 phút | Vấn đề và ba nhóm người dùng | Một slide mục tiêu |
| 1–3 phút | Kiến trúc và luồng request | Sơ đồ frontend → gateway → services → storage |
| 3–5 phút | CV, nộp đơn và quyền employer | Một đường đi từ trang đến API, handler, index |
| 5–7 phút | Requirement retrieval, công thức và giải thích | e5_requirements + MatchEvidence |
| 7–9 phút | LoRA và thiết kế thực nghiệm | F01, F02 và số steps thực |
| 9–11 phút | Hiệu quả và hạn chế | F10, F07, F06 với epoch rõ ràng |
| 11–12 phút | Đóng góp và hướng phát triển | Quyết định T0 runtime, T2 nghiên cứu |

Không cần đọc hết mọi số trên hình. Nói kết quả chính rồi giải thích một trường hợp. F10 phải nêu hai mốc epoch trước khi nói về mức cải thiện. Nếu thời gian ngắn, dùng F02/F10/F06 làm ba hình chính.

## 5. Kịch bản demo 6–8 phút

1. Khởi động trước giờ bảo vệ bằng script trong hướng dẫn. Kiểm tra giao diện, gateway và model. Đảm bảo có fixture hư cấu và đã thử toàn bộ click trên máy sẽ demo.
2. Đăng nhập ứng viên. Mở một job, chọn CV và phân tích. Chỉ vào một yêu cầu matched cùng một yêu cầu chưa xác minh. Giải thích thang 100 và bằng chứng.
3. Thực hiện nộp hồ sơ nếu fixture chưa nộp, hoặc mở đơn đã có để tránh nộp trùng. Không sửa database chỉ để làm lại cảnh demo.
4. Đổi sang employer. Mở đúng job, xem CV qua đơn, bấm xếp hạng, mở giải thích và quyết định trạng thái thủ công.
5. Đổi sang admin. Chỉ luồng duyệt tin hoặc quản lý trạng thái có dữ liệu phục hồi được. Thực hành trước, tránh khóa tài khoản đang dùng demo.
6. Nếu được hỏi code, mở App.jsx, component matching, handler application, migration unique index và e5_server theo đường đi đã học.

Chuẩn bị PDF/ảnh/video dự phòng đã ghi rõ là bản demo lưu sẵn nếu có sự cố mạng hoặc Docker. Không trình bày một ảnh lưu sẵn như phản hồi trực tiếp của hệ thống đang chạy.

## 6. Ôn trong 5 buổi

| Buổi | Bài thực hành | Điều kiện tự đạt |
|---|---|---|
| 1 | Vẽ kiến trúc không nhìn tài liệu, đi từ main.jsx đến 3 route | Phân biệt component, context, service, gateway và database |
| 2 | Trace login, upload, ứng tuyển, tải CV employer | Chỉ đúng 6 chỗ kiểm tra quyền và ràng buộc nộp trùng |
| 3 | Tự tính H từ R/K và cap; tự tính Precision/Recall/F1 | Giải thích vì sao cap 0,49 không chắc đổi nhãn |
| 4 | Mở e5_train, giải thích batch, accumulation, LoRA và resume | Tính 40/80 optimizer steps và phân biệt 128/488 mẫu |
| 5 | Trình bày 12 phút, demo rồi trả lời ngẫu nhiên 10 câu | Mỗi câu có câu trả lời ngắn, cơ chế, nguồn và giới hạn |

Chấm mỗi câu theo thang 0–3. Mức 0 chưa biết, 1 thuộc thuật ngữ, 2 giải thích được ví dụ, 3 mở được code và phân tích được trường hợp lỗi. Ưu tiên ôn các câu dưới mức 2 trước khi học thêm công nghệ ngoài phạm vi.

## 7. Câu chốt đóng góp

“Đồ án triển khai một hệ thống tuyển dụng có phân quyền và quy trình hồ sơ thực hiện qua các dịch vụ. Phần nghiên cứu xây dựng cách đối chiếu từng yêu cầu với bằng chứng CV, khảo sát LoRA và tách ảnh hưởng của encoder khỏi quy tắc chấm điểm. Kết quả cho thấy T2 có tiềm năng ở truy hồi bằng chứng nhưng chưa vượt baseline ổn định về Macro F1, vì vậy hệ thống giữ T0 và dùng T2 làm hướng nghiên cứu tiếp theo.”

Điểm bảo vệ phụ thuộc cả sản phẩm, đóng góp cá nhân, chất lượng thực nghiệm và cách trả lời. Tài liệu này giúp chuẩn bị bằng chứng, không thể bảo đảm một mức điểm cụ thể.
