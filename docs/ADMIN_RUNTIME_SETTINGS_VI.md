# Cấu hình hệ thống trên giao diện (spec 021)

Trang **Admin → Cài đặt hệ thống**. Các tab dưới đây đổi được khi hệ thống đang chạy, không cần sửa `.env` hay triển khai lại.
Mọi thay đổi có hiệu lực trên các dịch vụ trong khoảng 30–60 giây và được ghi vào tab **Lịch sử thay đổi** (ai, lúc nào, cũ → mới).

## Thứ tự ưu tiên của một giá trị

1. Giá trị admin đã lưu trên giao diện (nguồn `ui`).
2. Biến môi trường của dịch vụ (nguồn `env`).
3. Giá trị mặc định trong `microservices/shared/src/settings-registry.js` (nguồn `default`).

**Đặt lại** một tab sẽ xóa các giá trị đã lưu của tab đó, để giá trị quay về `env` / mặc định. Việc đặt lại cũng được ghi lịch sử.
Nếu user-service không trả lời, các dịch vụ giữ giá trị đã tải lần trước, hoặc dùng env / mặc định nếu chưa tải được lần nào.

## Các tab

| Tab | Nội dung | Lưu ý |
|---|---|---|
| AI & hạn mức | Công tắc CV Studio và các tính năng con, phỏng vấn thử, chấm ứng viên, danh mục kỹ năng; hạn mức mỗi ngày | Tắt công tắc cha thì công tắc con cũng tắt. Hạn mức 0 = chặn mọi lượt mới. Cờ của ai-service (agent lộ trình, RAG giáo trình) chỉ đọc, lấy từ env của FSD (`ROADMAP_AGENT_ENABLED`, `RAG_TEXTBOOK_ENABLED`): giữ hai biến này giống ai-service |
| Trọng số chấm | Trọng số mặc định khi chấm CV với tin | Tổng trọng số nhóm phải bằng 100; kỹ năng bắt buộc ≥ ưu tiên; hệ số mạnh ≥ yếu ≥ thiếu |
| Consent | Phiên bản thông báo consent của CV Studio, chuyển sang phỏng vấn thử, chấm ứng viên | Nâng phiên bản CV Studio / handoff buộc người dùng đồng ý lại; consent chấm ứng viên chỉ áp dụng cho đơn nộp sau đó |
| Trạng thái hồ sơ | Tên (vi/en), thứ tự, ẩn / hiện 9 trạng thái hồ sơ | `pending` và `withdrawn` luôn hiện. Không thêm được mã mới. Tên mới chỉ thay ở danh sách chọn; badge, bảng và KPI vẫn dùng bản dịch có sẵn |
| Danh mục kỹ năng | Kỹ năng và alias dùng khi tách kỹ năng tin tuyển dụng | Tạo bản nháp → thêm / sửa / gộp / ngừng dùng → Xuất bản. Không xóa được kỹ năng. Alias không được trùng giữa hai kỹ năng đang dùng. Phiên bản v1 nạp từ `user-service/data/skill_dictionary.v1.yaml` bằng `npm run seed:skill-catalog` |
| Lịch sử thay đổi | Mọi lần lưu / đặt lại, lọc theo khóa | Chỉ đọc |

Hai người cùng sửa một khóa: người lưu sau nhận thông báo xung đột, màn hình tải lại giá trị mới nhất và người đó phải lưu lại.

## Danh mục kỹ năng và ai-service

Cờ **Dùng danh mục kỹ năng do admin quản lý** (`skill_catalog.enabled`) mặc định tắt. Khi tắt, việc tách kỹ năng dùng file danh mục có sẵn trong ai-service như trước.
Chỉ bật cờ này sau khi ai-service đã hỗ trợ trường `skill_catalog` của `POST /api/jd/skills` (spec 021 T040). Nếu bật sớm, mọi lượt tách JD sẽ lỗi.
Mỗi kết quả tách JD ghi lại phiên bản danh mục đã dùng (`job_skill_extractions.catalog_version`).

## Triển khai

Thứ tự triển khai: migration → user-service → các dịch vụ khác → FE. Giữ mọi cờ ở trạng thái tắt khi triển khai.
- Migration user-service: `003_runtime_settings.sql`, `004_skill_catalog_versions.sql`. Migration interview-service: `008_job_skill_extractions_catalog_version.sql`.
- Các dịch vụ đọc cấu hình cần `USER_SERVICE_URL` (chỉ host, ví dụ `http://user-service:3000`) và `INTERNAL_SERVICE_TOKEN`.
- Trước khi triển khai FE, chạy `curl /api/settings/public`: kết quả phải khớp các biến `VITE_CV_STUDIO_*` đang bật. Nếu không khớp, CV Studio sẽ biến mất trên giao diện.

Hợp đồng API: `microservices/contracts/internal-api-v1.md`, mục "Runtime settings and skill catalog".
