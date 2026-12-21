# Bộ học toàn repo HireReady theo kiến trúc microservices

## Tài liệu chuyên sâu mới

- [05. Ý nghĩa file web và chuỗi gọi](05-Web-y-nghia-file-va-luong-goi.md)
- [06. API chính và nghiệp vụ](06-Web-API-va-nghiep-vu.md)
- [07. Schema, MinIO, Redis, volume và artifact](07-Luu-tru-DB-MinIO-Redis-va-artifact.md)
- [08. Model local, nguồn dataset và fine-tuning](08-AI-local-dataset-va-finetune.md)
- [PDF chuyên sâu](Chuyen-sau-web-API-luu-tru-E5.pdf) và [Word chuyên sâu](Chuyen-sau-web-API-luu-tru-E5.docx)

Các tài liệu 05–08 có thể đọc liên tiếp để trace dữ liệu từ màn hình đến nơi lưu. Đây là bộ bổ sung riêng, giữ nguyên sổ tay tổng quan đã có.

Phạm vi gồm toàn bộ các nhóm thành phần microservices trong repo, frontend, dữ liệu, E5, phỏng vấn, CV Studio, worker, kiểm thử, CI và triển khai. Bỏ phần monolith khỏi lộ trình. Bắt đầu từ bản đồ repo, sau đó trace từng request từ UI đến service, dữ liệu và dependency.

- [00. Bản đồ toàn repo và lộ trình đọc bảy buổi](00-Ban-do-repo-microservices.md)
- [01. Kiến trúc, cấu trúc file và luồng web](01-Nam-vung-he-thong.md)
- [02. Dữ liệu, huấn luyện và đánh giá E5](02-Nam-vung-E5.md)
- [04. Phỏng vấn, CV Studio và các câu 53–64](04-Phong-van-CV-Studio.md)
- [03. 52 câu phản biện web/E5 và kịch bản demo](03-Luyen-phan-bien-va-demo.md)
- [Bản Word tổng hợp](So-tay-bao-ve-HireReady.docx)
- [Bản PDF tổng hợp](So-tay-bao-ve-HireReady.pdf)

Các bảng và sơ đồ Mermaid trong Markdown dùng để tra cứu mã nguồn. Bản Word/PDF chuyển sơ đồ thành mô tả đường đi để đọc khi in. Các con số ML dẫn từ báo cáo development đã lưu trong artifacts-e5. Số liệu mô phỏng không được dùng làm kết quả thực nghiệm.

Đợt soạn tài liệu này chỉ đọc mã, cấu hình, test và kết quả development. Không chạy lại huấn luyện, benchmark, khởi động stack hay gọi upstream AI. Các kết quả kiểm thử được nêu là kết quả lịch sử trong báo cáo. Cần đọc target của Playwright trước khi chạy vì cấu hình mặc định trỏ đến staging.
