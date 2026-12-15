# Kiến trúc và API của demo

Browser React/Vite → gateway Nginx → identity, user, company, job, resume, application, notification và matching. Mỗi service có database/user PostgreSQL riêng; matching dùng pgvector `vector(384)`. MinIO giữ CV private và ảnh công ty; Redis stream vận chuyển outbox event và marker cache. Các migration có version, không xóa database. Compose độc lập được sinh từ base đóng băng bằng `scripts/build-product-compose.py`; sửa generator khi cần rồi sinh lại (chỉ thao tác với profile demo).

Matching dùng `product_demo.py`, gọi scorer `e5_server.analyze` và helper persistence từ `app.py` nguyên trạng. Không dùng các public session fixture của research harness. JWT do identity-service phát; Node middleware và adapter xác minh trạng thái hiện tại qua identity, chặn account inactive/blocked và JWT mang role cũ. Khi identity không sẵn sàng, request riêng tư trả 503. Internal API dùng credential riêng, bị redact khỏi log.

## Dữ liệu

| DB | Nội dung chính |
|---|---|
| identity_db | users, mật khẩu hash, role/status |
| user_db | profile, audit/settings, saved_items theo user_id |
| company_db | công ty, owner, metadata ảnh, active/inactive |
| job_db | JD, employer, trạng thái xuất bản và duyệt, outbox |
| resume_db | owner, metadata file, content hash, soft deletion, outbox |
| application_db | candidate/job, CV được nộp, status/notes, outbox |
| matching_db | model_versions, match_results, e5_embeddings vector(384), processed_events |
| notification_db | thông báo theo owner, xử lý event idempotent |

`user-service/migrations/002_saved_items.sql` bổ sung dữ liệu đã lưu; các migration vector/scorer chính thức không đổi. CV ứng tuyển tải trực tiếp qua application-service sau kiểm tra người sở hữu job; không redirect sang endpoint chỉ dành cho ứng viên. Application phải gắn CV hợp lệ của chính user hoặc file upload, job đang mở và đã duyệt. Employer không thể tự duyệt job. Job chưa công khai chỉ owner/admin đọc được.

## API sử dụng chính

Tất cả private endpoint nhận `Authorization: Bearer …`, truyền qua gateway localhost:8088. Response domain thường `{success,data}`; lỗi FastAPI matching dùng `{detail}` và client hiển thị thông báo.

| API | Quyền / hành vi |
|---|---|
| POST /api/auth/register, /login; GET /me | public register chỉ jobseeker/employer; xác thực trạng thái hiện tại |
| GET/PUT /api/users/profile | chủ tài khoản |
| GET/PUT /api/users/saved-items | chủ tài khoản; jobs/companies array tối đa 500 mỗi loại |
| GET /api/users, /statistics; PUT /:id/role, /:id/status | admin; audit thay đổi |
| GET /api/companies, /:id; /mine | công khai active; /mine có JWT |
| POST /api/companies; PUT /:id | employer tạo, owner/admin sửa |
| GET /api/companies/all; PATCH /:id/status | admin, phân trang 50; ẩn/hiện danh bạ |
| GET /api/jobs; /:id; /my-jobs; /all | công khai approved/open; private job owner/admin; /all admin |
| POST /api/jobs; PUT /:id; PATCH /:id/status | employer owner/admin; approvalStatus chỉ admin |
| GET /api/resumes; POST /upload; GET /:id/download; PUT /:id/default; DELETE /:id | chỉ owner (admin có quyền download), PDF/DOCX tối đa 5 MB |
| POST /api/applications; GET /email/:email | candidate tự nộp/xem; không nhận CV người khác |
| GET /api/applications?jobId=…; /:id; /:id/resume | employer sở hữu job hoặc admin; lọc trước phân trang |
| PUT/PATCH /api/applications/:id/status | employer owner/admin quyết định thủ công |
| POST /api/matches/jobs/:jobId/resumes/:resumeId | candidate owner; đọc CV/JD mới trước cache lookup |
| POST /api/matches/jobs/:jobId/ranking | employer owner; chỉ CV đã ứng tuyển job này; tối đa 20 |
| GET /api/matches/resumes/:id/text | candidate owner, trích văn bản thật; lỗi 422 nếu không đọc được |
| POST /api/matches/resumes/:id/revision | owner, text 20–40000 ký tự; lưu DOCX mới qua resume-service |

Scorer cung cấp required/preferred/unspecified, evidence, experience, seniority, education, recommendations/limitations. UI không sửa điểm hoặc suy diễn “thiếu kỹ năng” khi evidence không có. Quyền CV được xác minh trước khi trả cache; key tách phiên bản và actor. Redis không chứa CV text; bản kết quả có bằng chứng chỉ nằm trong database matching riêng. Event cập nhật/xóa invalidates embedding; hash nguồn ngăn dùng kết quả cũ kể cả event đến trễ.

Bounded CPU: một inference pipeline tại một thời điểm, 2 Torch threads, matching memory limit 1536 MiB và không swap trong container. Đây là cấu hình vận hành demo, không thay gate RAM/latency chính thức. Đo đơn lẻ bằng HTTP được ghi riêng cached/uncached, không công bố percentile khi chưa có thí nghiệm tương ứng.
