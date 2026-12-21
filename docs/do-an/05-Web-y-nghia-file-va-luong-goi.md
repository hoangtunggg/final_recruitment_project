# Web — ý nghĩa file, nội dung chính và luồng gọi

Phạm vi microservices. Các đường dẫn tính từ gốc repo, đối chiếu commit a6b32eb. Đây là hướng dẫn đọc code, không phải xác nhận stack đang chạy. Đọc tiếp 06 để tra API, 07 để hiểu lưu trữ và 08 để theo dõi E5/dataset.

## 1. Một trang web được tạo ra thế nào?

```text
index.html
  → src/main.jsx
      → src/i18n/index.js              khởi tạo bản dịch
      → src/index.css                 nạp style
      → src/App.jsx                   providers và router
          → Route                     URL khớp trang nào
              → Page                  tổ chức nội dung trang
                  → Component         một phần giao diện
                  → Hook/Context      state và xử lý tương tác
                      → Service       gửi HTTP
                          → Gateway   chọn backend
                              → Router/Handler
                                  → SQL / MinIO / service khác
```

Không phải mọi page đều đi qua đủ các lớp trên. Component matching gọi Axios trực tiếp, trong khi ứng tuyển dùng applicationService. Khi đọc một màn hình, trace import và hàm event thực tế thay vì giả định cấu trúc thống nhất.

## 2. Nhóm file khởi tạo và cấu hình

| File | Nội dung chính | File hoặc thành phần gọi tiếp |
|---|---|---|
| index.html | Meta, title và vùng root | main.jsx qua module script |
| src/main.jsx | createRoot, StrictMode, CSS và i18n | App.jsx |
| src/App.jsx | QueryClient, các provider, route, lazy/Suspense | AuthProvider, Layout, Page, route guard |
| src/utils/apiConfig.js | Đọc VITE_API_URL, tạo API_BASE_URL và API_URL | Được service/component import |
| vite.config.js | Plugin React, target build và vendor chunks | Được Vite đọc lúc dev/build |
| tailwind.config.js | Tokens và cấu hình tiện ích style | CSS được build theo class dùng trong src |
| postcss.config.js | Pipeline CSS | Công cụ build đọc |
| package.json | Lệnh dev/build/lint/test và dependency | npm chạy script tương ứng |
| package-lock.json | Phiên bản dependency đã khóa | npm ci dùng để cài tái lập |
| Dockerfile.product-demo | Cài dependency, copy frontend, chạy Vite | compose.product-demo.yaml |
| vercel.json | SPA fallback và cache asset | Nền tảng triển khai frontend đọc |

API_URL đã chứa `/api`, còn API_BASE_URL là gốc. Nhầm hai biến này dễ tạo `/api/api`. Địa chỉ API nằm ở frontend nhưng secrets của DB/internal service phải giữ ở backend.

## 3. Page, component, hook, context và service khác nhau thế nào?

Page là đơn vị gắn với route, ví dụ JobDetailPage. Component là phần UI có thể tái sử dụng, ví dụ JobDetailHeader hoặc MatchEvidence. Hook gom state và logic có vòng đời React, ví dụ useJobApplication. Context chia sẻ state cho nhiều nhánh, ví dụ AuthContext. Service là tập hàm HTTP, ví dụ resumeService.

Ví dụ thay đổi màu nút nên bắt đầu từ component UI/tokens. Sửa điều kiện nhập form nên xem hook validation. Thay body API phải kiểm tra service và handler backend. Thay quyền đọc dữ liệu phải sửa/xác minh backend, không chỉ ẩn component.

## 4. Từng nhóm file giao diện chính

| Nhóm | File quan trọng | Nội dung và trạng thái cần theo dõi |
|---|---|---|
| Phiên | context/AuthContext.jsx, hooks/useAuth.js | user, token, loading, initializing, login/logout và xác minh phiên |
| Chặn route | components/auth/ProtectedRoute, EmployerRoute, AdminRoute | Khi nào chờ, redirect login hoặc từ chối portal |
| Trang chủ | pages/public/HomePage.jsx | Ghép hero, danh mục, tìm kiếm và danh sách tin |
| Danh sách job | pages/public/home/useHomeJobsBrowser.js, home-job-filtering.js, job-search-matching.js | State bộ lọc, điều kiện tìm kiếm, tập kết quả |
| Chi tiết job | pages/public/JobDetailPage.jsx | Ghép chi tiết, saved job, modal và matching |
| Đọc job | pages/public/job-detail/useJobDetail.js | Tải dữ liệu, loading và lỗi |
| Nộp hồ sơ | pages/public/job-detail/useJobApplication.js | Form, file CV, validation, submitting/success |
| Modal | JobApplicationModal.jsx | Input, thông báo lỗi và nút submit |
| Dashboard ứng viên | pages/UserDashboard.jsx | Khu vực CV, đơn và nội dung cá nhân |
| CV | components/dashboard/useCandidateResumes.js | Đọc/upload/chọn mặc định/xóa CV qua resumeService |
| Chỉnh văn bản CV | components/dashboard/ResumeTextEditor.jsx | Đọc text, chỉnh và tạo bản DOCX mới |
| Employer | pages/employer/PostJob, ManageJobs, EditJob, JobApplicants | Tạo/sửa tin và xử lý hồ sơ ứng tuyển |
| Phần bảng job | pages/employer/manage-jobs/ | Tách bảng và dialog xóa khỏi page |
| Thống kê employer | pages/employer/analytics/ | Hiển thị KPI, funnel và phân tích theo job |
| Admin | pages/admin/UsersManagementEnhanced, JobsManagement, CompanyManagement | Vai trò/trạng thái user, duyệt tin, quản lý danh bạ |
| UI chung | components/ui/ | Button, Card, Select và các trạng thái tương tác |
| Ngôn ngữ | i18n/index.js, resources.js, locales/ | Namespace, khóa dịch, tài nguyên Việt/Anh |
| Theme | context/ThemeContext.jsx, styles/, index.css | Lựa chọn theme và tokens hiển thị |

Muốn biết một nút nằm ở file nào, tìm câu chữ trong i18n để lấy translation key rồi tìm key trong src. Với một tên tiếng Anh như “Phân tích CV”, còn có thể tìm các endpoint matches trong source để lần ngược về component.

## 5. Theo dõi luồng đăng nhập

```text
pages/auth/Login.jsx
  → AuthContext.login
      → services/authApi.login
          → POST /api/auth/login
              → gateway nginx.conf
                  → identity-service/src/server.js
                      → SELECT identity_db.users
                      → bcrypt.compare
                      → ký JWT và trả public user
      → cập nhật user/token + localStorage + header
      → router hiển thị vùng phù hợp
```

AuthContext gọi API kiểm tra phiên khi tải trang. shared auth ở backend kiểm tra JWT rồi đối chiếu tài khoản hiện tại qua identity. Thay đổi state client chỉ là phản ánh kết quả server, không tự cấp quyền dữ liệu.

## 6. Theo dõi luồng ứng tuyển

```text
JobDetailPage.jsx
  → useJobApplication(jobId, user.name)
      → mở JobApplicationModal
      → kiểm tra phone và tệp CV, tối đa 5 MiB
      → services/applicationService.submitApplication
          → FormData → POST /api/applications
              → application-service handler
                  → đọc job qua job-service
                  → kiểm tra active/Published + approved
                  → kiểm tra user chưa có đơn đang hiệu lực
                  → kiểm tra quyền CV nếu dùng resumeId
                  → lưu object nếu tải trực tiếp
                  → transaction INSERT applications + outbox
                  → DTO response
      → success hoặc thông báo lỗi
```

Phone là trường bắt buộc ở form hiện tại nhưng backend cho phép nhiều thông tin ứng viên là tùy chọn. Đây là khác biệt giữa validation trải nghiệm client và hợp đồng backend. Backend luôn lấy email chủ thể từ req.user để tránh tin email người gửi tùy ý.

## 7. Theo dõi luồng upload CV

Dashboard → useCandidateResumes → resumeService.uploadResume hoặc hàm tương ứng → multipart `/api/resumes/upload` → Multer/file filter → owner từ JWT → hash và object key → PutObject MinIO → INSERT resumes trong resume_db → response DTO → tải lại danh sách.

Tên gọi chính xác của method service phải xem export trong file, còn đường đi endpoint là điểm neo ổn định. Khi download, frontend dùng blob từ response để tạo file tải. Server không đưa credential MinIO xuống browser.

## 8. Theo dõi luồng lưu việc làm

SavedJobsProvider giữ state đã lưu của phiên. Khi đăng nhập, saved-items được lấy/ghi qua user-service. `saved_items` có jobs/companies dạng mảng JSONB. Khách chưa đăng nhập có thể dùng localStorage riêng. Khi đổi tài khoản phải xét cả state context và dữ liệu lấy từ server để tránh hiển thị dữ liệu phiên trước.

## 9. Theo dõi matching trong web

JobDetailPage → JobMatchAnalysis → lấy danh sách CV của user → nhấn analyze → POST matches với jobId/resumeId → product_demo.match/compute → trả result → MatchEvidence render.

JobApplicants → ApplicantRanking → POST ranking → lấy các đơn thuộc job → compute cho mỗi CV → sắp điểm giảm dần → trả danh sách → mỗi dòng dùng MatchEvidence giống bên ứng viên. Một output được tái dùng giữa hai vai trò giúp tránh viết lại logic giải thích.

ResumeTextEditor dùng GET text rồi POST revision. Backend tạo một DOCX mới qua resume-service. Đây là thao tác nội dung, không bảo đảm giữ layout PDF gốc hay tự cập nhật CV của đơn cũ.

## 10. File backend xử lý gì?

| Nhóm file | Nội dung chính |
|---|---|
| service/src/server.js | Tạo router, mount path, định nghĩa handler, kiểm quyền, gọi SQL và boot |
| shared/src/index.js | Middleware, pool DB, transaction, log, chuẩn lỗi, publisher/consumer |
| service/migrations/*.sql | Schema, index, check/unique constraint theo phiên bản |
| shared/src/migrate.js | Đọc và áp dụng migration theo cơ chế của stack |
| service/test/ và test-support/ | Test hành vi, fixture và dependency giả lập phục vụ test |
| service/Dockerfile | Cách cài và chạy service trong container |
| gateway/nginx.conf | Chọn upstream theo URL, điều chỉnh body/rate/timeout |

Handler bất đồng bộ thường bọc asyncHandler để lỗi đi về middleware chung. `withTransaction` bảo đảm rollback khi một bước SQL lỗi. Pool không mở một connection DB mới cho từng query. Các hàm DTO chuyển tên cột snake_case thành camelCase của API, ví dụ resume_id thành resumeId.

## 11. Tự kiểm tra đã hiểu file

Với một file đang mở, hãy trả lời sáu câu. Ai import/chạy file này? Đầu vào là gì? State hoặc dữ liệu nào được thay đổi? Nó gọi file/service nào? Nó trả gì khi lỗi? Test nào đi qua logic này? Nếu chưa trả lời được, tiếp tục trace đúng một request cụ thể thay vì đọc thêm tên thư mục.
