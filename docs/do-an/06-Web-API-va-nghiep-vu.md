# API chính và nghiệp vụ phía web

Các endpoint dưới đây phục vụ hiểu luồng, không phải danh sách mọi route trong repo. Căn cứ là router service và tài liệu ARCHITECTURE_AND_API.vi.md. Đầu URL demo là http://localhost:8088. Browser cần Bearer JWT cho route riêng tư.

## 1. Định danh và người dùng

| HTTP và path | Chủ thể | Hành vi nghiệp vụ |
|---|---|---|
| POST /api/auth/register | Khách | Tạo jobseeker/employer, không tự đăng ký admin |
| POST /api/auth/login | Khách | Xác minh mật khẩu, trả token/public user |
| POST /api/auth/google | Khách | ID-token Google khi có cấu hình phù hợp |
| GET /api/auth/me | Người đã xác thực | Kiểm tra phiên và tài khoản |
| GET/PUT /api/users/profile | Chủ tài khoản | Đọc/sửa hồ sơ cá nhân |
| GET/PUT /api/users/saved-items | Chủ tài khoản | Lưu danh sách jobs/companies |
| GET /api/users, /api/users/statistics | Admin | Danh sách và thống kê tài khoản |
| PUT /api/users/:id/role hoặc /status | Admin | Đổi quyền hoặc trạng thái, kiểm soát quyền token cũ |

JWT payload chứa định danh/role để server xác minh. Client không được tự nhận quyền bằng cách sửa object user trong localStorage. Cùng một URL profile nhưng server luôn suy chủ thể từ phiên.

## 2. Công ty và việc làm

| HTTP và path | Chủ thể | Hành vi |
|---|---|---|
| GET /api/companies, /:id | Công khai theo điều kiện | Đọc danh bạ công ty active |
| GET /api/companies/mine | Employer | Công ty thuộc tài khoản |
| POST /api/companies | Employer | Tạo doanh nghiệp |
| PUT /api/companies/:id | Owner/admin | Cập nhật thông tin |
| GET /api/companies/all | Admin | Xem danh sách quản trị |
| PATCH /api/companies/:id/status | Admin | Ẩn/hiện danh bạ |
| GET /api/jobs | Công khai | Lọc, phân trang các tin được phép hiển thị |
| GET /api/jobs/:id | Công khai hoặc owner/admin tùy trạng thái | Đọc JD |
| GET /api/jobs/my-jobs | Employer | Danh sách tin do mình quản lý |
| GET /api/jobs/all | Admin | Danh sách quản trị |
| POST /api/jobs | Employer/admin theo handler | Tạo tin |
| PUT /api/jobs/:id | Owner/admin | Sửa tin |
| PATCH /api/jobs/:id/status | Owner/admin, trường duyệt chỉ admin | Đổi trạng thái có phân quyền |

Một tin có status và approval_status riêng. Đang mở chưa đủ để ứng tuyển nếu chưa approved. Giá trị mặc định của cột trong SQL không thay thế chính sách handler gán khi tạo. Nên mở route tạo tin để giải thích nghiệp vụ thay vì chỉ nhìn default trong migration.

## 3. CV và đơn ứng tuyển

| HTTP và path | Điều kiện chính | Kết quả |
|---|---|---|
| GET /api/resumes | Theo user đã xác thực | Danh sách CV của mình |
| POST /api/resumes/upload | PDF/DOCX, tối đa 5 MiB | Lưu file/metadata, trả resumeId |
| GET /api/resumes/:id/download | Owner/admin | File riêng tư |
| PUT /api/resumes/:id/default | Owner | Đổi CV mặc định |
| DELETE /api/resumes/:id | Owner | Soft-delete CV và phát event |
| POST /api/applications | Ứng viên, job mở/approved, có CV | Tạo đơn, snapshot job, phát event |
| GET /api/applications/email/:email | Chính ứng viên theo kiểm tra handler | Đọc đơn thuộc chủ thể |
| GET /api/applications?jobId=... | Employer owner/admin | Danh sách được lọc trước phân trang |
| GET /api/applications/:id | Employer owner/admin | Chi tiết một đơn |
| GET /api/applications/:id/resume | Quyền xem đơn | Đọc đúng tệp đã nộp/liên kết |
| GET /api/applications/:id/matching-content | Employer owner | Nội dung CV dùng cho matching |
| PUT/PATCH /api/applications/:id/status | Employer owner/admin | Cập nhật trạng thái thủ công |
| PUT /api/applications/:id/withdraw | Ứng viên owner/admin | Rút đơn |

Các trạng thái được schema chấp nhận gồm pending, under_review, shortlisted, interview_scheduled, interviewed, offered, accepted, rejected và withdrawn. Danh sách enum hợp lệ không đồng nghĩa có đầy đủ state machine cấm mọi chuyển trạng thái không mong muốn. Handler hiện kiểm giá trị hợp lệ và quyền, cần đọc logic trước khi khẳng định ràng buộc thứ tự chuyển.

Ví dụ request nộp đơn có thể dùng multipart với jobId và tệp resume. Một luồng khác dùng resumeId để tham chiếu CV có sẵn. Không mặc định mọi form của frontend đều dùng nhánh resumeId, modal hiện tại chọn file upload.

## 4. Matching và trả bằng chứng

| HTTP và path | Người gọi | Xử lý |
|---|---|---|
| POST /api/matches/jobs/:jobId/resumes/:resumeId | Chủ CV | Chấm một cặp |
| POST /api/matches/jobs/:jobId/ranking | Chủ job employer | Chấm tối đa 20 đơn mới nhất trong job và sort |
| GET /api/matches/resumes/:id/text | Chủ CV | Trích xuất văn bản để xem/sửa |
| POST /api/matches/resumes/:id/revision | Chủ CV | Tạo DOCX mới từ văn bản chỉnh sửa |

```json
{
  "success": true,
  "cached": false,
  "data": {
    "overallScore": "điểm 0 đến 100",
    "componentScores": "điểm thành phần",
    "requirementAnalysis": "yêu cầu và đoạn bằng chứng",
    "constraintAnalysis": "kiểm tra vai trò/kinh nghiệm",
    "unverifiedRequirements": "yêu cầu chưa xác minh"
  }
}
```

Khối trên minh họa tên trường, giá trị chuỗi mô tả không phải response mẫu chạy thật. Khi phân tích một lỗi, kiểm tra envelope `data` ở mỗi lớp, vì service có thể trả response.data còn component lại đọc response.data.data.

## 5. Studio và phỏng vấn

| Nhóm route | Nhiệm vụ |
|---|---|
| /api/resumes/studio/consents/:purpose | Đồng ý, đọc hoặc thu hồi theo purpose/version |
| /api/resumes/studio/documents | CRUD document có cấu trúc |
| /api/interviews/cv-studio/* | Parse/review/hints/JD với flag, consent, quota và upstream |
| /api/interviews/quota | Ngân sách phiên |
| /api/interviews/ai/start, next-turn, finalize | Vòng đời phiên AI có ownership |
| /api/interviews/history* | Lịch sử theo user |
| /api/interviews/voice/* | Đường voice được allowlist, không proxy tùy ý |

Các route này cần dependency và flags riêng. Chức năng tồn tại trong repo không đồng nghĩa được profile product-demo cung cấp đầy đủ. Đọc tài liệu 04 cho state và sequence.

## 6. Những quy tắc nghiệp vụ phải giải thích được

Ứng viên không tự lấy CV của người khác chỉ bằng resumeId. Employer không xem đơn thuộc job khác. Admin duyệt tin độc lập với chủ tin. Cùng user/job chỉ có một đơn không withdrawn nhờ unique partial index. Điểm AI không tự đổi trạng thái đơn. Đơn lưu snapshot job nhưng scoring hiện tại dùng dữ liệu job mới. Xóa CV liên kết có thể ảnh hưởng khả năng tải lại nếu chưa có chính sách lưu bản nộp độc lập.

## 7. Lỗi và ý nghĩa

400 là đầu vào không hợp lệ theo nhiều handler Node. 401 là thiếu/sai phiên hoặc role trong token đã cũ. 403 là tài khoản/role/owner không được phép theo route. 404 có thể là đối tượng không tồn tại, flag tắt hoặc server chủ ý che đối tượng không thuộc quyền. 409 là xung đột/unique ở các nhánh chuẩn hóa chung. 413 là quá dung lượng, 422 thường là lỗi trích xuất ở matching. 429 dùng cho quota/rate hoặc hàng chờ ở một số route. 502/504 liên quan upstream AI, 503 là dependency/bận/chưa sẵn sàng.

Không suy tất cả route sẽ trả cùng status cho cùng tình huống. Ví dụ nộp đơn trùng được handler kiểm sớm có thể trả 400, unique race được lớp lỗi chung có thể ra 409. Contract cần xét cả method, status và body.

## 8. Cách tra API từ mã

Vào gateway tìm location để xác định service. Trong server.js tìm mount path và router.get/post/put/patch/delete. Với Studio theo router.use đến module con. Kiểm tra middleware trước handler, các lệnh SQL và DTO sau cùng. Đọc test route để hiểu các trường hợp ẩn/không quyền. Thứ tự khai báo route cụ thể trước `/:id` cũng quan trọng để tránh một tên route bị hiểu thành ID.
