# Tài liệu nắm vững HireReady trước bảo vệ

Phần này đi sâu vào web tuyển dụng, CV, ứng tuyển, phân quyền và E5 theo kiến trúc microservices. Đọc bản đồ toàn repo ở tài liệu 00 và các module phỏng vấn/CV Studio ở tài liệu 04. Tài liệu đối chiếu mã nguồn tại commit a6b32eb để học và thực hành giải thích.

## 1. Phải nói được trong 60 giây

“HireReady hỗ trợ ứng viên tìm việc, quản lý CV và ứng tuyển. Nhà tuyển dụng quản lý tin và xem xét hồ sơ. Quản trị viên quản lý tài khoản, doanh nghiệp và duyệt tin. Frontend React gửi HTTP đến Nginx, gateway chuyển yêu cầu đến các dịch vụ Node.js hoặc dịch vụ đối sánh FastAPI. PostgreSQL lưu dữ liệu nghiệp vụ, MinIO lưu CV, Redis chuyển sự kiện. Phần AI dùng Multilingual E5 Small để tìm bằng chứng cho từng yêu cầu, kết hợp quy tắc và giới hạn điểm. T0 là baseline của demo, T2 là phương án LoRA cấp yêu cầu được nghiên cứu và so sánh. Kết quả AI hỗ trợ con người xem hồ sơ.”

Bạn cần mở được file nguồn khi bị hỏi “phần này ở đâu”. Học theo mỗi đường đi của dữ liệu sẽ hiệu quả hơn học từng file rời rạc.

## 2. Xác định đúng phiên bản hệ thống

| Thành phần | Ý nghĩa và cách trình bày |
|---|---|
| `compose.product-demo.yaml` | Profile microservices local đang được dùng làm căn cứ trình diễn. |
| `scripts/product-demo.sh` | Tạo secrets khi chưa có, xác minh/tải T0, build, khởi động và seed dữ liệu. |
| `microservices/matching-service/product_demo.py` | Adapter phục vụ luồng matching trong demo. |
| `microservices/matching-service/app.py` | Dịch vụ matching gốc và các helper lưu model/vector. Adapter tái sử dụng một số helper. |
| `ml-service/e5_server.py` | Bộ chấm điểm E5 dùng chung. |
| `ml-service/server.py` | Có phần server cũ và các hàm trích xuất/quy tắc được E5 tái sử dụng. |
| `ml-service/train.py`, `model.py` | Dòng mô hình cũ. Huấn luyện E5 phải tìm `e5_train.py`. |
| `CVJD_MATCHING_ENABLED=false` | Giữ cờ production tắt. Demo có guard riêng và frontend có cờ `VITE_` riêng. |
| `thesis-t2/simulation/` | Hình mô phỏng, không phải số đo của checkpoint. |

Không suy ra hạ tầng thực chạy chỉ từ tên một file. Đi từ script start đến compose, command và các volume mount để xác định mã đang được dùng.

## 3. Sơ đồ kiến trúc cần vẽ được

```mermaid
flowchart TD
    U[Trình duyệt React và Vite] --> G[Nginx API gateway]
    G --> I[identity-service]
    G --> US[user-service]
    G --> C[company-service]
    G --> J[job-service]
    G --> R[resume-service]
    G --> A[application-service]
    G --> N[notification-service]
    G --> M[matching-service FastAPI]
    I & US & C & J & R & A & N --> P[PostgreSQL với database và user theo dịch vụ]
    M --> V[matching_db và pgvector]
    R & A --> S[MinIO lưu tệp riêng tư]
    J & R & A --> O[Outbox trong PostgreSQL]
    O --> E[Redis Streams]
    E --> N
    E --> M
```

Profile demo dùng chung một container PostgreSQL nhưng chia database và tài khoản theo dịch vụ. Đây là tách quyền sở hữu dữ liệu ở mức logic, chưa phải mỗi dịch vụ một máy chủ database riêng.

HTTP đồng bộ dùng khi cần câu trả lời ngay, ví dụ đọc job hoặc kiểm tra chủ sở hữu CV. Sự kiện bất đồng bộ dùng cho tác vụ theo sau thay đổi, ví dụ thông báo hoặc đánh dấu embedding cũ. Hệ thống có tính nhất quán cuối cùng ở những dữ liệu dẫn xuất này.

Lợi ích microservices là tách trách nhiệm, quyền dữ liệu và vòng đời triển khai. Đổi lại có độ trễ mạng, nhiều thành phần vận hành và khó bảo đảm giao dịch xuyên dịch vụ. Với quy mô đồ án, modular monolith cũng là lựa chọn hợp lý. Không nên bảo vệ microservices bằng lập luận nó luôn nhanh hơn.

## 4. Bản đồ thư mục và file frontend

| File/thư mục | Trách nhiệm | Điểm cần giải thích |
|---|---|---|
| `index.html` | Khung HTML có root để React mount | SPA nhận giao diện từ JavaScript. |
| `src/main.jsx` | `createRoot`, StrictMode, CSS và i18n | Entry point, khác với nơi định nghĩa router. |
| `src/App.jsx` | Providers, routes, lazy/Suspense, QueryClient | Tổ chức các vùng public, ứng viên, employer, admin. |
| `src/pages/public/` | Trang chủ, chi tiết job, công ty | Nội dung công khai và điểm bắt đầu của ứng tuyển. |
| `src/pages/UserDashboard.jsx` | Khu vực ứng viên | Hồ sơ, việc đã lưu, đơn đã nộp. |
| `src/pages/employer/` | Quản lý tin và ứng viên | `PostJob`, `ManageJobs`, `EditJob`, `JobApplicants`. |
| `src/pages/admin/` | Quản trị | `UsersManagementEnhanced`, `JobsManagement`, `CompanyManagement`. |
| `src/components/auth/` | Route guard | Ẩn/điều hướng theo phiên và vai trò để người dùng thao tác đúng. |
| `src/context/AuthContext.jsx` | Phiên đăng nhập, token, login/logout | Token lưu localStorage, gọi backend kiểm tra phiên. |
| `src/context/` | State chia sẻ theo miền nghiệp vụ | `JobContext`, `ApplicationContext`, `SavedJobsContext`, `ThemeContext`. |
| `src/services/` | Hàm HTTP gọi API | Có cả `jobApi` và `jobService`, `applicationApi` và `applicationService`; trace import của trang cụ thể để biết cái nào được dùng. |
| `src/utils/apiConfig.js` | Tạo URL API từ `VITE_API_URL` | `API_BASE_URL` là gốc, `API_URL` có hậu tố `/api`. |
| `src/components/ui/` | Thành phần giao diện dùng chung | Button, Card, Select giúp đồng nhất trạng thái và kiểu hiển thị. |
| `src/index.css`, `tailwind.config.js` | CSS, màu và design tokens | Tránh mỗi trang đặt màu hoặc kích thước khác nhau. |
| `src/i18n/` | Tài nguyên dịch, cấu hình và helper | Nội dung Việt/Anh, tên namespace và khóa bản dịch. |
| `src/components/candidate/JobMatchAnalysis.jsx` | Chọn CV và gọi API phân tích | Các state loading-resumes, idle, analyzing, complete, error. |
| `src/components/candidate/MatchEvidence.jsx` | Hiển thị bằng chứng | Dùng kết quả scorer, không tự sửa prediction. |
| `src/components/employer/ApplicantRanking.jsx` | Gọi xếp hạng và mở giải thích | Dùng cùng MatchEvidence, tối đa 20 đơn của job. |
| `src/components/dashboard/ResumeTextEditor.jsx` | Sửa nội dung hồ sơ thành bản mới | Không phải trình biên tập PDF giữ nguyên bố cục. |

### Những câu React phải trả lời được

- Component là đơn vị giao diện có props và state. Props truyền đầu vào từ cha xuống, state thay đổi theo tương tác và kích hoạt render.
- `useState` giữ trạng thái của component. `useEffect` đồng bộ với tác vụ ngoài render như tải danh sách CV. Cần dependency đúng và cleanup để kết quả bất đồng bộ không cập nhật sau khi unmount.
- Trong `JobMatchAnalysis`, biến `active` trong effect ngăn setState khi đã rời trang. Nó không hủy HTTP thật như AbortController.
- Context giảm truyền props qua nhiều lớp. TanStack Query quản lý dữ liệu phía server và vòng đời cache. Không phải mọi trang trong repo đều sử dụng Query chỉ vì App có provider.
- `lazy` và Suspense trì hoãn tải trang ít dùng. Trang chủ được import trực tiếp. Giảm bundle đầu vào có lợi cho tải trang, nhưng cần fallback khi tải route.
- `key` ổn định giúp React giữ đúng danh tính từng mục. ID đơn tốt hơn vị trí trong bảng, nhất là sau sắp xếp.
- Guard frontend phục vụ điều hướng. Backend vẫn phải kiểm tra mọi yêu cầu vì người dùng có thể gọi HTTP trực tiếp.
- Các biến `VITE_` được đưa vào frontend và người dùng có thể xem. Không đặt password database, JWT secret hoặc internal token trong đó.
- localStorage tồn tại sau reload. Token ở đó có nguy cơ bị đọc nếu có XSS. Hướng nâng cấp là đánh giá cookie HttpOnly/Secure và biện pháp CSRF theo cơ chế phiên được chọn, cùng CSP và kiểm soát HTML đầu vào.
- Đăng xuất xóa token/user và header mặc định, đồng thời xóa query CV Studio. Với state/cache khác, cần kiểm tra riêng từng luồng đổi tài khoản trước khi tuyên bố tất cả đã được xóa.

## 5. Backend, dữ liệu và hợp đồng API

Mỗi dịch vụ có `package.json`, Dockerfile, thư mục `src`, `migrations` và có thể có test. `src/server.js` thường tập trung router và boot. `microservices/shared/src/index.js` cung cấp pool, auth, roles, transaction, outbox, log và lỗi dùng chung. Khi cần thay đổi xác thực, phải xét tác động tới mọi dịch vụ nhập bộ dùng chung này.

| Dịch vụ | Dữ liệu chịu trách nhiệm | API đại diện |
|---|---|---|
| identity | users, password_hash, role, status | `/api/auth/register`, `/login`, `/me` |
| user | profile, saved_items, thiết lập | `/api/users/profile`, `/saved-items` |
| company | company, owner, trạng thái | `/api/companies`, `/mine` |
| job | JD, employer, duyệt và trạng thái tin | `/api/jobs`, `/my-jobs`, `/all` |
| resume | metadata CV, owner, object key, content hash | `/api/resumes/upload`, `/:id/download` |
| application | user/job/resume IDs, snapshot job, trạng thái | `/api/applications`, `/:id/resume` |
| notification | thông báo theo người nhận | `/api/notifications` |
| matching | model_versions, match_results, embedding | `/api/matches/jobs/:id/resumes/:id`, `/ranking` |

`microservices/contracts/` và `docs/product-demo/ARCHITECTURE_AND_API.vi.md` giúp tìm hợp đồng, nhưng handler hiện tại là nơi xác nhận hành vi thực. Response Node thường `{success,data}`, lỗi có `error`. FastAPI có thể trả `{detail}`. Frontend phải xử lý đúng dạng, không chỉ kiểm tra HTTP 200.

### Kiến thức database phải gắn với ví dụ

- Primary key UUID định danh bản ghi. Foreign key bảo đảm quan hệ trong cùng database. Các ID xuyên dịch vụ không tự có foreign key xuyên database, vì vậy cần kiểm tra qua API và xử lý đối tượng không còn tồn tại.
- PostgreSQL `jsonb` lưu snapshot JD và metadata linh hoạt. Trường lọc thường xuyên vẫn nên có kiểu dữ liệu và index rõ ràng. Không chuyển mọi dữ liệu thành JSON rồi bỏ ràng buộc.
- Truy vấn dùng `$1`, `$2` và mảng tham số để tách dữ liệu khỏi cú pháp SQL. Tên cột sắp xếp do người dùng truyền vẫn cần allowlist.
- Index `(job_id, application_date DESC)` hỗ trợ danh sách đơn theo job và thời gian. Index có chi phí ghi và lưu trữ.
- `uq_active_application` là unique index `(user_id,job_id)` với điều kiện `status <> 'withdrawn'`. Hai request đồng thời vẫn bị ràng buộc database chặn nộp trùng. Kiểm tra SELECT ở handler chỉ giúp trả thông báo sớm.
- `withTransaction` dùng BEGIN/COMMIT/ROLLBACK và trả connection về pool. Ghi đơn và outbox cùng transaction để tránh có đơn mà mất sự kiện.
- Transaction PostgreSQL không bao trùm MinIO. Có khả năng upload object xong rồi ghi DB thất bại tạo tệp mồ côi. Hướng xử lý là cleanup bù, trạng thái upload hoặc lịch dọn tệp.
- Xóa CV hiện dùng `deleted_at`, tức soft delete. Không khẳng định tệp vật lý đã được xóa ngay khỏi MinIO nếu chưa có quy trình xác minh.
- pgvector lưu `vector(384)` cho E5. Migration ghi rõ dùng tìm kiếm cosine chính xác và chưa chọn HNSW vì thiếu benchmark corpus. Không khẳng định repo đã có ANN index.

## 6. Sáu luồng cần diễn giải từ click đến DB

### 6.1. Đăng nhập và thu hồi quyền

Login → `authApi.login` → Nginx `/api/auth/login` → identity chuẩn hóa email, tìm user, `bcrypt.compare` → JWT HS256 → AuthContext giữ phiên → request tiếp theo gửi Bearer token.

Middleware `auth()` trong shared kiểm tra chữ ký và hạn, rồi gọi identity internal để đọc trạng thái mới. Nếu bị khóa trả 403, role đổi trả 401, identity lỗi trả 503. Đây là đánh đổi ưu tiên kiểm soát quyền hiện tại với chi phí phụ thuộc identity. JWT không mã hóa nội dung payload. Bcrypt băm mật khẩu để xác minh, không có thao tác giải mã mật khẩu.

### 6.2. Tạo và duyệt tin

Employer nhập form → jobService → job-service kiểm tra role, owner và dữ liệu → ghi tin. Admin dùng API duyệt. Public GET chỉ công khai tin đủ điều kiện. Ẩn nút duyệt trên UI không đủ, API cũng phải chặn employer tự duyệt.

### 6.3. Upload và tải CV

Chọn PDF/DOCX → multipart FormData → resume-service kiểm tra giới hạn → tạo object key, lưu MinIO và metadata PostgreSQL → trả ID. Download kiểm tra owner/admin rồi stream nội dung với `private, no-store`. Internal đọc nội dung dùng token dịch vụ và bị gateway chặn đường nội bộ công khai.

MIME/đuôi file chưa chứng minh file hoàn toàn an toàn. Bộ trích xuất có thể thất bại. PDF scan chưa có lớp text cần OCR, hiện không đủ căn cứ để tuyên bố xử lý tốt mọi CV scan.

### 6.4. Ứng tuyển và xem hồ sơ

JobDetailPage → `useJobApplication`/modal → application API → kiểm tra tin đang mở và approved, CV thuộc user hoặc có tệp tải lên → INSERT application + outbox → trả DTO. Employer xem danh sách theo job phải qua kiểm tra owner rồi mới phân trang.

Nếu dùng `resumeId`, đơn liên kết tới bản CV được chọn. Nếu tải file trực tiếp, metadata/object nằm trong application. Endpoint employer `/:id/resume` đọc theo nhánh tương ứng. Cần phân biệt snapshot JD lưu trong đơn với JD mới được lấy khi tính matching hiện tại. Không bảo đảm đơn luôn giữ được CV tải xuống sau khi người dùng xóa CV liên kết nếu chưa có chính sách lưu phiên bản.

### 6.5. Ứng viên phân tích CV–JD

```mermaid
sequenceDiagram
    participant UI as JobMatchAnalysis
    participant M as product_demo.py
    participant I as identity
    participant S as job/resume service
    participant DB as matching_db
    participant E as e5_server
    UI->>M: POST jobId và resumeId + JWT
    M->>I: Xác minh tài khoản hiện tại
    M->>S: Đọc JD và CV được cấp quyền
    M->>M: Hash nội dung và phiên bản
    M->>DB: Tìm kết quả cùng đầu vào
    alt Đã có kết quả
        DB-->>M: Kết quả lưu
    else Chưa có kết quả
        M->>E: Trích text, truy hồi, chấm điểm
        E-->>M: Điểm và bằng chứng
        M->>DB: Lưu kết quả
    end
    M-->>UI: Hiển thị MatchEvidence
```

Nguồn được đọc và quyền được kiểm tra trước khi dùng kết quả cache. Hash bao gồm CV bytes và dữ liệu job. Redis marker không chứa CV. Nội dung kết quả/bằng chứng nằm trong matching_db. Cache trong bộ nhớ model lưu embedding, khác cache kết quả ở database và khác cache frontend.

### 6.6. Nhà tuyển dụng xếp hạng

`ApplicantRanking` gọi `/api/matches/jobs/{id}/ranking`. Adapter kiểm tra job owner, đọc tối đa 20 đơn mới nhất trong job, lấy CV đã nộp qua application-service, gọi compute rồi sort điểm giảm dần. Lỗi từng CV trả tại dòng tương ứng. Đây là chấm và xếp hạng tập đã lấy, không phải tự truy hồi mọi CV trong database bằng pgvector.

## 7. Sự kiện và tính nhất quán

Trong transaction nghiệp vụ, `addOutbox` ghi event vào PostgreSQL. Publisher chọn bản ghi chưa publish bằng `FOR UPDATE SKIP LOCKED`, gửi Redis XADD rồi đánh dấu published. Nếu Redis nhận thành công mà transaction DB chưa commit, event có thể được gửi lại. Vì vậy consumer phải chống xử lý trùng bằng `processed_events` và event ID.

Matching nhận thay đổi/xóa rồi invalidates embedding. Notification tạo thông báo. Không nên nói “exactly once”. Cần phân biệt ghi sự kiện bền vững với khả năng phục hồi pending message sau crash. Việc kiểm tra reclaim, retry và lỗi Redis là phần cần đánh giá thêm trước triển khai lớn.

## 8. Triển khai và các lệnh cần thuộc

```bash
# Xác minh model đã có, không tải thêm
python3 scripts/e5-demo.py --offline T0
# Chạy demo và xem trạng thái
bash scripts/product-demo.sh start
bash scripts/product-demo.sh ps
bash scripts/product-demo.sh logs --tail=30 matching-service
# Kiểm tra gateway
curl -fsS http://localhost:8088/health
# Dừng, giữ dữ liệu
bash scripts/product-demo.sh stop
```

Container là tiến trình dùng chung kernel host. Image là bản đóng gói filesystem và cấu hình. Named volume giữ dữ liệu qua vòng đời container. `depends_on` có điều kiện healthcheck giúp thứ tự khởi động nhưng không bảo đảm một dependency sẽ khỏe vĩnh viễn. Health gateway chỉ xác nhận gateway trả lời, không đủ xác nhận mọi nghiệp vụ.

Frontend demo chạy Vite và mount src phục vụ phát triển. Không mô tả profile này như một cấu hình frontend production đã tối ưu hoàn toàn. `npm run build` tạo bundle dist, đó là bước khác với đang chạy Vite dev server.

## 9. Hạn chế nên chủ động trình bày

Phạm vi hiện là demo local dùng dữ liệu hư cấu. Các điểm cần mở rộng gồm OCR, dữ liệu thật có quyền sử dụng, cân bằng và độ tin cậy nhãn, kiểm thử tải, quyền đọc token ở client, xử lý pending event, cleanup object mồ côi, lưu phiên bản CV và xếp hạng vượt 20 đơn. Đưa ra hạn chế kèm phương án đo hoặc sửa thể hiện hiểu hệ thống hơn một cam kết tổng quát rằng hệ thống đã hoàn chỉnh.
