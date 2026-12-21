# Bản đồ toàn bộ repo theo kiến trúc microservices

Đây là điểm bắt đầu của bộ ôn tập HireReady. Phạm vi bao gồm mọi nhóm thành phần của hệ thống microservices, các module tùy chọn, công cụ thử nghiệm và triển khai. Không đi vào mã monolith. Căn cứ rà soát là mã tại commit a6b32eb. Việc một chức năng tồn tại trong mã không xác nhận chức năng đó đang bật hoặc dependency của nó đang chạy.

## 1. Cách nhìn tổng thể

Repo có năm nhóm việc. Nhóm sản phẩm là giao diện React và các API nghiệp vụ. Nhóm dữ liệu gồm PostgreSQL, MinIO và Redis. Nhóm AI cục bộ là E5 matching. Nhóm tích hợp AI bổ sung là phỏng vấn và CV Studio, có backend-for-frontend gọi ai-service/voice-service nằm ở repo khác. Nhóm kỹ thuật hỗ trợ gồm Docker, test, CI, các script thực nghiệm, tài liệu và artifact.

Không học bằng cách đọc từ đầu đến cuối mọi file. Với mỗi module, lần lượt xác định người dùng, màn hình, request, router, điều kiện quyền, dữ liệu lưu, lỗi có thể xảy ra và test chứng minh hành vi. Đó là cách kiểm tra mình đã hiểu một module.

## 2. Vai trò của các thư mục cấp cao

| Vị trí | Nội dung cần biết | Điểm vào để đọc |
|---|---|---|
| `src/` | Toàn bộ frontend sản phẩm | main.jsx → App.jsx → route → page → component/hook → service |
| `public/` | Logo và tài nguyên dùng URL trực tiếp | favicon.svg, logo.png |
| `microservices/` | Dịch vụ nghiệp vụ, gateway và kho dữ liệu | compose.microservices.yaml và server.js từng service |
| `ml-service/` | Mã model, huấn luyện, đánh giá và pipeline dữ liệu | e5_model.py, e5_train.py, e5_metrics_v2.py |
| `notebooks/` | Các điểm vào thực nghiệm GPU | Kaggle/Colab notebook và script được cell gọi |
| `scripts/` | Chạy demo, seed, kiểm tra invariant, fixture và browser flow | product-demo.sh, e5-demo.py, seed-product-demo.py |
| `tests/unit/` | Kiểm thử logic frontend và hợp đồng dữ liệu | Tìm test theo tên hook/helper |
| `tests/performance/` | Kịch bản đo tải nghiệp vụ | Đọc target và cách tạo dữ liệu trước khi chạy |
| `e2e/` | Playwright theo vai trò và tính năng | spec, fixtures và support |
| `.github/workflows/` | Pipeline CI hiện có | ci.yml |
| `ops/` | Cấu hình Nginx và quan sát hệ thống | prometheus.microservices.yml, Grafana provisioning |
| `docs/` | Hướng dẫn nghiệp vụ, migration, triển khai và báo cáo | product-demo/, MICROSERVICES_MIGRATION_VI.md |
| `design-system/` | Quy ước hình thức giao diện | MASTER.md |
| `.agents/skills/` | Hướng dẫn/công cụ hỗ trợ tác giả phát triển | Không phải module xử lý request của sản phẩm |
| `output/` | Ảnh và đầu ra kiểm thử lưu sẵn | playwright/ |
| `dist/` | Kết quả build frontend | Được sinh từ src, không phải nguồn sửa chính |
| `node_modules/` | Dependency đã cài | Phiên bản tái lập dựa vào package-lock.json |

Các thư mục cache như __pycache__, .pytest_cache và .playwright-cli phục vụ công cụ. Chúng không phải tầng nghiệp vụ. Tệp .env thật chứa cấu hình máy cụ thể, không dùng nội dung secrets trong slide hay câu trả lời.

## 3. Các cấu hình chạy microservices

| Tệp | Dùng để hiểu phần nào |
|---|---|
| `compose.microservices.yaml` | Cấu hình cơ sở dịch vụ. Xác định build context, environment, dependency, network và volume. |
| `compose.product-demo.yaml` | Demo local có dữ liệu hư cấu, frontend 5173, gateway 8088, matching adapter riêng. |
| `compose.microservices.team.yaml` | Override bind cổng cho nhóm truy cập. Phạm vi mạng rộng hơn loopback cần được xét theo máy chạy. |
| `compose.microservices.staging.yaml` | Kết nối mạng edge với stack AI khác và TLS proxy, frontend triển khai riêng. |
| `compose.microservices.production.yaml` | Override TLS, tài nguyên và frontend static theo cấu hình production. Có tệp không đồng nghĩa đã chứng nhận triển khai. |
| `compose.research.yaml` | Harness nghiên cứu E5 biệt lập. Không đồng nhất với demo sản phẩm có phân quyền thực. |
| `compose.performance.yaml` | Override công cụ đo lên stack nghiên cứu, dùng performance_stack.py. |

Docker Compose hợp nhất cấu hình theo thứ tự `-f`. Cú pháp `!override` và `!reset` thể hiện thay/loại giá trị khi hợp nhất, cần phiên bản Compose hỗ trợ. Khi đọc tài liệu một profile, luôn kiểm tra đủ các file override.

Dockerfile dịch vụ Node khai báo dependency và command khởi động. Matching dùng Python và PyTorch CPU. Dockerfile.product-demo phục vụ frontend local. Vite build tách vendor-react, vendor-query và vendor-icons trong vite.config.js. vercel.json fallback đường dẫn về index.html để React Router xử lý URL và cache dài cho asset có tên hash.

## 4. Toàn bộ miền nghiệp vụ

| Miền | Màn hình | Service chịu trách nhiệm |
|---|---|---|
| Định danh | Login, Register, GoogleSignInButton | identity-service |
| Hồ sơ người dùng | UserDashboard, cài đặt employer | user-service và identity tùy trường dữ liệu |
| Việc đã lưu | SavedJobsContext và dashboard | user-service |
| Công ty | CompanyJobsPage, EmployerSettings, CompanyManagement | company-service |
| Việc làm | HomePage, JobDetailPage, PostJob, ManageJobs, JobsManagement | job-service |
| Hồ sơ CV | Dashboard CV, ResumeTextEditor | resume-service và matching cho đọc/sửa văn bản demo |
| Ứng tuyển | Modal, danh sách đơn, JobApplicants | application-service |
| Thông báo | Context và trang thông báo | notification-service |
| Đối sánh E5 | JobMatchAnalysis, ApplicantRanking, MatchEvidence | matching-service |
| Phỏng vấn AI | InterviewPage, lịch sử và roadmap | interview-service → ai-service/voice-service bên ngoài repo |
| CV Studio | CvStudioPage, StudioHomePage, StudioDocumentPage | resume-service + interview-service → ai-service |
| Quản trị | AdminDashboard, Users/Jobs/CompanyManagement | Các service theo miền, không có một admin DB duy nhất |

Trang thống kê tổng hợp và trang cài đặt phải được kiểm tra theo API đang gọi. Có giao diện không có nghĩa mọi thẻ số liệu đều là chỉ số quan sát đã được chứng thực. Phân biệt số đếm nghiệp vụ với số liệu hiệu năng hệ thống.

## 5. Cấu trúc frontend đầy đủ

`src/main.jsx` nạp CSS, i18n và App. `src/App.jsx` dựng router và các provider. Quyền đi vào portal thể hiện qua ProtectedRoute, EmployerRoute và AdminRoute. Các layout theo vai trò giữ sidebar/nội dung chung, page tổ chức màn hình, component xử lý một phần giao diện, hook gom state và tác vụ, service tạo request.

| Nhóm | Nơi đọc và điều cần nắm |
|---|---|
| Tìm kiếm | pages/public/home/useHomeJobsBrowser.js, home-job-filtering.js, job-search-matching.js. Xác định điều kiện nào lọc client, điều kiện nào truyền API. |
| Chi tiết job | pages/public/job-detail/useJobDetail.js, useJobApplication.js và các component Header/Body/Sidebar/Modal. |
| Hồ sơ ứng viên | pages/UserDashboard.jsx và components/dashboard. |
| Employer | pages/employer có dashboard/, analytics/, manage-jobs/ tách phần hiển thị. |
| Admin | pages/admin có layout và các trang theo đối tượng. |
| Phỏng vấn | hooks/useInterviewSession.js điều phối, các hook nhỏ giữ chat, recorder, voice, stream, lịch sử. |
| CV Studio | hooks/useStudio*.js, useSectionReview.js, useSuggestionFlow.js; utils/resume-studio chứa biến đổi/validation dữ liệu. |
| API AI | services/interviewApiClient.js là client HTTP nền, interview-sse.js đọc stream, studioService.js tạo API nghiệp vụ Studio. |
| UI và ngôn ngữ | components/ui, index.css, styles/, tailwind.config.js, i18n/locales/vi và en. |

Để tìm một nút, tìm chuỗi tiếng Việt trong i18n lấy translation key, rồi tìm key trong component, tiếp tục trace hàm onClick. Với nội dung viết trực tiếp, tìm chuỗi ở src. Đây là kỹ năng điều hướng mã hữu ích khi hội đồng hỏi bất ngờ.

## 6. Cấu trúc backend và quy ước dùng chung

`microservices/shared/src/index.js` cung cấp createService, auth/roles/internalAuth, asyncHandler, withTransaction, addOutbox và event publisher/consumer. `shared/src/migrate.js` tổ chức áp dụng migration. Mỗi service có tài khoản/database riêng và module giao tiếp qua HTTP hoặc event.

| Thư mục | File và dữ liệu trọng tâm |
|---|---|
| identity-service | server.js, google-sign-in.js, migrations identity/Google. Mật khẩu hash, OAuth ID-token khi cấu hình, role và status. |
| user-service | server.js, migrations users/saved_items. Profile, saved jobs/companies, thiết lập/audit tùy route. |
| company-service | server.js, migrations companies/company_media. Ownership, trạng thái danh bạ, media. |
| job-service | server.js, migrations jobs/job_media. Nội dung tin, chủ tin, phê duyệt và outbox. |
| resume-service | server.js và src/studio/. File CV, metadata, documents, consent và review đã lưu. |
| application-service | server.js và 001_applications.sql. Đơn, snapshot JD, tệp nộp hoặc CV liên kết, unique active application. |
| notification-service | server.js và migrations. Consumer tạo/đọc trạng thái thông báo theo user. |
| interview-service | server.js, session-store, upstream-proxy, history và cv-studio. BFF cho AI upstream. |
| matching-service | product_demo.py, app.py, migrations vector. HTTP matching và lưu kết quả/embedding. |
| gateway | nginx.conf, nginx.production.conf và proxy params. Định tuyến, timeout, giới hạn body/rate và đường internal. |
| object-storage | Dockerfile để chuẩn bị image MinIO. Nội dung object do service nghiệp vụ quản lý. |
| postgres | Cấu hình khởi tạo database/user của stack. Không sửa schema bằng tay khi có migration. |
| contracts | Mô tả hợp đồng dùng giữa các thành phần. Đối chiếu handler khi cần hành vi hiện tại. |
| data-migration | Công cụ chuyển dữ liệu sang dịch vụ, có dry-run, apply và verify. Học mục đích và giới hạn, không chạy apply để ôn tập. |

Không suy ra mọi dịch vụ đều có cấu trúc controller/service/repository giống nhau. Nhiều service Node hiện gom router trong server.js, trong khi Studio được chia module vì có nhiều quy trình và trạng thái.

## 7. Ba nhóm AI phải phân biệt

### 7.1. E5 matching cục bộ

Mã và trọng số được tải trong matching-service. Trả embedding, điểm, bằng chứng và các cờ kiểm tra bằng quy tắc. Training E5 nằm trong ml-service và notebooks. Đây là phần giải thích chi tiết ở tài liệu 02.

### 7.2. Phỏng vấn AI và giọng nói

Repo này có frontend và BFF, gọi ai-service/voice-service do một repo khác cung cấp. Đường API đi qua gateway và interview-service để kiểm tra quyền, quota, gắn internal token. Không được mô tả logic sinh câu hỏi hoặc mô hình STT upstream như code hiện có trong repo này.

### 7.3. CV Studio

Tài liệu CV có cấu trúc, đồng ý sử dụng dữ liệu và review lưu ở resume-service. Interview-service điều phối parse/review/hints/JD với AI upstream. Chức năng này có cờ độc lập và capabilities runtime. Không nhầm Studio review với điểm hybrid E5 của product demo.

## 8. Cờ và phụ thuộc

| Cờ/cấu hình | Ý nghĩa |
|---|---|
| VITE_API_URL | Gốc API frontend, được đưa vào mã client. |
| CVJD_MATCHING_ENABLED | Cờ matching production phía server. |
| CVJD_PRODUCT_DEMO_ENABLED và DEPLOYMENT_SCOPE | Guard riêng cho adapter demo hư cấu. |
| VITE_CVJD_MATCHING_ENABLED | Quyết định hiển thị tính năng matching client. |
| CV_STUDIO_ENABLED / VITE_CV_STUDIO_ENABLED | Cổng vào Studio server/client. |
| CV_STUDIO_JD_ENABLED, SECTION_REVIEW_ENABLED, HINTS_ENABLED | Các nhánh tính năng Studio, có bản mirror frontend tương ứng. |
| CV_STUDIO_JD_WORKER_ENABLED | Cho phép worker trích xuất JD, còn cần Studio bật. |
| INTERVIEW_HANDOFF_ENABLED | Cho phép chuyển từ review sang phỏng vấn theo các điều kiện backend. |
| AI_SERVICE_URL / VOICE_SERVICE_URL | Địa chỉ upstream. Secret nội bộ được giữ phía server. |
| GOOGLE_CLIENT_ID | Cấu hình Google ID-token nếu muốn dùng. Không có cấu hình thì không thể khẳng định luồng đã hoạt động. |

Flag client chỉ điều khiển giao diện. Server vẫn phải tự chặn endpoint. Capabilities cho biết upstream hỗ trợ hợp đồng nào, không nên hiện tính năng chỉ dựa vào một flag build. Profile product demo không tự cung cấp đầy đủ upstream AI phỏng vấn/Studio.

## 9. Kiểm thử, CI và quan sát

`.github/workflows/ci.yml` hiện có ba nhóm. Frontend chạy npm ci, lint, unit và build trên Node 22. Matrix chạy test tám service Node. Job Python cài requirements và pytest test_contract.py của matching. Việc CI tồn tại không có nghĩa phiên bản hiện tại đang xanh, cần xem kết quả chạy cụ thể nếu muốn báo trạng thái.

Unit ở tests/unit tập trung helper, shape dữ liệu và trạng thái. Test trong service có thể mock dependency hoặc cần TEST_DATABASE_URL. E2E ở e2e đi qua trình duyệt và backend, tạo dữ liệu. Test performance có mục đích khác, cần mẫu và protocol đo tải rõ ràng.

Đặc biệt, playwright.config.js mặc định hướng E2E_API_URL đến một API staging. Chạy npm run e2e mà chưa đọc cấu hình có thể tạo dữ liệu bên ngoài máy. Nếu cần test local phải chủ động chỉ định target và biết fixture làm gì. Lượt ôn tập này không chạy E2E hoặc thay đổi dữ liệu.

Prometheus lưu chuỗi số liệu, Grafana hiển thị dashboard từ datasource. Các tệp ops là cấu hình, cần kiểm tra compose thực có bật exporter/metrics endpoint đó không. Health HTTP không thay bài kiểm thử nghiệp vụ. Một percentile cần nhiều mẫu hợp lệ, cached/uncached phải tách và nhớ phạm vi RAM container so với RSS process/host.

## 10. Artifact, dữ liệu và tái lập

Model inference, báo cáo và checkpoint nằm trong artifacts-e5 bị ignore. Gói GitHub Releases phục vụ trọng số inference T0–T3, không bao gồm toàn bộ dữ liệu nghiên cứu. Export Kaggle khác image Docker, image khác checkpoint, checkpoint khác calibration. Model merge epoch 10 cũng khác dự đoán epoch 5 lưu sẵn.

Dataset V3 có các file dataset_v3_core/pipeline/acquisition/annotations và test tương ứng. Đây là hạ tầng cho provenance, ingestion và annotation. Có code và test không chứng minh đã có dữ liệu thật được phép train. Trạng thái các báo cáo trước là DATASET_BLOCKED và synthetic research limited, cần bằng chứng phê duyệt mới nếu muốn thay kết luận.

Những script có tên create_locked/freeze/evaluate_locked phục vụ protocol benchmark lịch sử. Không chạy chúng để xem thử trong buổi ôn. Nội dung Locked V8 và predictions không nằm trong phạm vi đọc của tài liệu này. Không cần mở benchmark để hiểu cấu trúc, training hoặc evaluator development.

## 11. Quy trình tự điều tra một lỗi

1. Xác định trang và profile đang chạy, lấy endpoint từ Network.
2. Phân biệt lỗi client trước request, lỗi gateway, lỗi service hay upstream.
3. Theo x-request-id nếu có, xem log đúng service và HTTP status.
4. Với 401/403, kiểm tra phiên, status, role và ownership. Với 404, xét cả không tồn tại, flag tắt và đối tượng không được cấp quyền.
5. Với 422, kiểm tra schema hoặc tệp không trích text được. Với 429, kiểm tra rate/quota. Với 502/504, kiểm tra upstream và timeout.
6. Đọc dữ liệu bằng phương thức không thay đổi trạng thái, chọn test tái hiện nhỏ và chỉ sửa sau khi xác định phạm vi.

Không dán token, file CV hoặc secrets vào log để tìm lỗi. Cần kiểm tra response shape trước khi sửa UI. Lỗi contract nhiều khi bắt nguồn từ data/data.data hoặc tên trường camelCase/snake_case.

## 12. Thứ tự đọc toàn repo trong bảy buổi

| Buổi | Đường đọc | Sản phẩm tự làm |
|---|---|---|
| 1 | Script start, compose, main.jsx, App.jsx | Vẽ bản đồ dịch vụ và liệt kê cờ của profile. |
| 2 | Login → authApi → identity → shared auth | Giải thích khóa tài khoản với token còn hạn. |
| 3 | Job/CV/application từ UI đến SQL | Tìm unique index, snapshot, ownership và cách tải file. |
| 4 | E5 input → evidence → score → cache | Tính tay một score và giải thích từng output. |
| 5 | E5 data → sampler → train → checkpoint → metrics | Phân biệt số mẫu, steps, epoch và con số giả lập. |
| 6 | Interview + Studio ở tài liệu 04 | Vẽ phụ thuộc upstream, quota, consent, scope và SSE. |
| 7 | Test, CI, Docker, docs và phản biện | Trace 3 lỗi bất kỳ và trình bày 12 phút không nhìn ghi chú. |

Một mục được coi là đã nắm khi bạn có thể giải thích đầu vào/đầu ra, tìm đúng file, nêu trường hợp lỗi và chỉ bằng chứng kiểm thử. Tài liệu là bản đồ để học toàn repo, không thay cho đọc các đoạn code của chính luồng bạn trình diễn.
