# Lưu trữ — dữ liệu nào ở đâu, ghi thế nào và liên hệ ra sao?

Đối chiếu các migration và handler microservices tại a6b32eb. Bảng trong tài liệu là mô tả schema, không chứa dữ liệu người dùng thực. Không truy vấn nội dung CV hoặc benchmark để soạn tài liệu này.

## 1. Phân loại theo mục đích

| Dữ liệu | Nơi lưu chính | Đơn vị quản lý |
|---|---|---|
| Email, hash mật khẩu, role/status | PostgreSQL identity_db.users | identity-service |
| Profile, kỹ năng khai báo, việc đã lưu | user_db | user-service |
| Công ty và job | company_db, job_db | Các service tương ứng |
| Bytes PDF/DOCX | MinIO object | resume/application-service |
| Tên, loại tệp, owner, hash và object key | resume_db.resumes hoặc application_db.applications.document | Service quản lý tệp |
| Đơn ứng tuyển và snapshot job | application_db.applications | application-service |
| Vector E5 | matching_db.e5_embeddings và bảng parts theo luồng | matching-service |
| Kết quả điểm, bằng chứng | matching_db.match_results.result JSONB | matching-service |
| Sự kiện trước khi gửi | outbox_events ở DB dịch vụ nguồn | Publisher |
| Sự kiện truyền giữa service | Redis Streams | Publisher/consumer |
| Dấu hiệu có kết quả demo | Redis key TTL | matching adapter |
| Phiên/quota/lịch sử phỏng vấn | interview_db | interview-service |
| Studio document/consent/review | resume_db | resume-service |
| Trọng số E5/tokenizer/calibration | Tệp trong artifacts-e5, mount vào container | Pipeline artifact và bộ nạp model |
| Dataset, checkpoint và báo cáo train | JSONL/Parquet/JSON/PT/safetensors ở artifact/Kaggle | Pipeline nghiên cứu |

Một vector của CV không phải bản sao trọng số model. Vector được suy ra cho từng đầu vào. Trọng số dùng chung cho mọi hồ sơ. Bảng model_versions chỉ ghi danh tính/metadata model, không chứa toàn bộ tensor trọng số.

## 2. PostgreSQL tổ chức theo dịch vụ

`microservices/postgres/init-databases.sh` tạo identity/user/company/job/resume/application/matching/notification/interview_db cùng role `<tên>_service`. Có một container PostgreSQL nhưng mỗi dịch vụ dùng DATABASE_URL và quyền database riêng. Role không có superuser, createdb hay createrole. Việc khởi tạo này diễn ra khi data directory được tạo lần đầu, không tự tạo lại mọi DB sau mỗi restart.

Schema từng miền được migration trong thư mục service tạo. Không có join SQL xuyên database theo ID user để thay cho API. Đối tượng xuyên miền được tham chiếu bằng UUID, xác minh qua API hoặc đồng bộ sự kiện. Một ID cùng kiểu uuid chưa đủ tạo foreign key xuyên database.

## 3. Identity và profile

`identity_db.users` có id, name, email, password_hash, role, status, email_verified, last_login và timestamps. Unique index lower(email) chống hai email chỉ khác chữ hoa/thường. Migration Google bổ sung cơ chế tài khoản Google, do đó khi giải thích trạng thái hiện tại cần đọc cả migration sau 001.

`user_db.profiles` có user_id làm khóa chính, phone, skills/experience/education JSONB, bio, location, website và các trường hồ sơ. Hai DB giữ cùng user ID để liên kết logic. Thay đổi xác thực thuộc identity; nội dung hồ sơ thuộc user.

`saved_items` có một hàng mỗi user_id, jobs/companies là mảng JSONB và updated_at. `system_settings` lưu category/value, `audit_logs` lưu action, performed_by, target_user_id và details. Không coi audit log là dữ liệu profile có thể tự chỉnh bởi người bị ghi nhận.

## 4. Công ty, job và đơn

| Bảng | Trường đáng chú ý | Ràng buộc/index cần hiểu |
|---|---|---|
| companies | id, owner_user_id, slug, details, logo_object_key, status | slug unique, index owner, GIN details |
| jobs | id, employer_id, company_id, title, description, requirements, skills, status, approval_status | index public/status, employer/date, GIN skills/search |
| applications | id, user_id, job_id, resume_id, job_snapshot, document, status, notes | unique active application theo user/job, index job/date và user/date |

applications.job_snapshot là JSONB giữ thông tin job lúc nộp. Document JSONB của đơn tải trực tiếp giữ objectKey, originalName, mimeType, size và contentHash. Các trường resume_id/job_id/user_id liên hệ xuyên miền theo logic, không phải mọi quan hệ đều có FK tại schema.

Unique index `uq_active_application` áp dụng khi status khác withdrawn. Nó bảo vệ cả trường hợp hai request cùng vượt kiểm tra SELECT. Các CHECK enum giúp chặn giá trị sai ở DB, còn điều kiện ai được đổi trạng thái phải do handler kiểm quyền.

## 5. File CV nằm trong MinIO thế nào?

MinIO là object storage tương thích S3. Ứng dụng dùng bucket cấu hình ở server và object key để Put/Get. Key thường tổ chức theo prefix hồ sơ hoặc đơn, user ID, UUID và tên đã xử lý, ví dụ minh họa `applications/<user-id>/<uuid>/cv.pdf`. Prefix không phải thư mục filesystem có quyền riêng tự động. Quyền do bucket policy và backend quyết định.

Quy trình upload gồm nhận multipart, kiểm loại/kích thước, lấy owner từ JWT, tính SHA-256 bytes, tạo key, PutObject, ghi metadata PostgreSQL và trả DTO. Backend giữ credential, client đọc file qua API có kiểm quyền. Resume service dùng bộ lọc file, nhưng MIME/đuôi tên không tự chứng minh mọi tệp hợp lệ và an toàn.

`resume_db.resumes` gồm các nhóm sau.

| Nhóm | Các cột |
|---|---|
| Định danh/quyền | id, user_id |
| Tham chiếu object | object_key, original_name, mime_type, file_size |
| Nội dung/phiên bản | content_hash, metadata, version |
| Vòng đời | is_default, created_at, updated_at, deleted_at |
| Tương thích | legacy_id, legacy_content BYTEA khi có dữ liệu theo nhánh tương thích |

Kích thước file được CHECK trong khoảng 1–5.242.880 byte. Unique index bảo đảm một CV mặc định còn hiệu lực mỗi user. Index owner chỉ xét deleted_at IS NULL để đọc danh sách hồ sơ hiện hành.

Khi download, handler đọc metadata, kiểm quyền, lấy object, trả stream/bytes với Content-Type và Content-Disposition. API internal có thể trả fileBase64 để dịch vụ khác xử lý. Base64 là cách mã hóa truyền dữ liệu, làm payload lớn hơn và không phải mã hóa bảo mật. Không mặc định DB lưu CV bằng base64.

## 6. Hai trường hợp CV trong đơn ứng tuyển

**Dùng resumeId có sẵn.** applications.resume_id trỏ logic tới CV của ứng viên. Khi employer tải, application-service kiểm quyền đơn rồi đọc linked resume. Nếu CV liên kết bị xóa, khả năng tải phụ thuộc dữ liệu còn truy cập được. Chưa thể khẳng định mọi đơn có một bản copy file vĩnh viễn.

**Tải file trực tiếp vào đơn.** Application-service tạo object trong MinIO và giữ metadata trong applications.document. Trường legacy_file_content có thể giữ bytes khi nhánh lưu tương thích được dùng.

Không được đồng nhất hai trường hợp. Câu “CV trong đơn không thay đổi khi sửa CV khác” khác với câu “đơn luôn tải được CV dù bản nguồn bị xóa”. Câu sau cần chính sách retention/versioning và test riêng.

## 7. Lưu model, vector và kết quả AI

### 7.1. model_versions

Các cột gồm id, name, architecture, vector_dimensions, metadata, quality_gate_passed, artifact_hash và created_at. Metadata chứa revision/scoring/calibration identities. `model_name()` ghép cấu hình version, scoring version và một phần fingerprint calibration để tách kết quả theo công thức đã dùng.

Đây là registry logic trong DB. Trọng số thực nằm ở file model.safetensors. Một hàng registry không chứng minh quality gate đã được phê duyệt hoặc model đã thay thế runtime.

### 7.2. e5_embeddings

Một hàng mô tả vector toàn tài liệu của một resume hoặc job. Cột gồm entity_type, entity_id, owner_user_id, model_version_id, content_hash, embedding vector(384), metadata, embedded_at và invalidated_at.

Unique key gồm entity_type/entity_id/model_version_id/content_hash. Khi nội dung đổi, helper đánh dấu vector cũ invalidated rồi lưu vector mới. Vector không bị thay nghĩa tại cùng model/version mà không có dấu vết hash. Tìm kiếm cosine chính xác được chọn trong schema hiện có, chưa có HNSW.

### 7.3. e5_embedding_parts

Bảng có entity_type/entity_id, part_type requirement hoặc evidence, embedding_role query hoặc passage, ordinal, model_version_id, document_hash, content_hash, vector và metadata. Nó hỗ trợ lưu vector từng phần theo phiên bản tài liệu.

**Phải phân biệt schema với đường ghi thực.** Handler gốc app.py gọi save_embedding_parts cho yêu cầu và bằng chứng. `product_demo.py.compute` hiện gọi save_embedding cho vector toàn văn rồi lưu match_results, không gọi save_embedding_parts. Vì vậy không thể suy mọi lần bấm phân tích trong demo đều ghi từng đoạn vào bảng parts.

### 7.4. match_results

| Cột | Ý nghĩa |
|---|---|
| user_id | Chủ hồ sơ/đối tượng kết quả theo luồng |
| resume_id, job_id | Cặp hồ sơ/công việc |
| model_version_id | Phiên bản scoring/encoder đã khai báo |
| input_hash | SHA-256 của CV bytes kết hợp dữ liệu job trong demo |
| result JSONB | overallScore, thành phần, requirementAnalysis, constraintAnalysis, evidence và limitations |
| created_at | Thời điểm tạo hàng |

Unique key kết hợp owner, resume, job, model version và input hash. Compute đọc bằng đầy đủ khóa, nếu có trả result, nếu chưa có thì chấm và upsert. Bằng chứng có thể chứa đoạn text CV nên bảng này cũng là dữ liệu cần bảo vệ, không chỉ là những con số vô danh.

## 8. Bốn dạng cache không được nhầm

| Dạng | Vị trí | Vòng đời/công dụng |
|---|---|---|
| State/query cache | Browser React/TanStack | Tối ưu hiển thị, cần xét cách ly phiên |
| Embedding cache | Bộ nhớ tiến trình E5 | Hash text → vector, mất khi restart process |
| Kết quả đã lưu | PostgreSQL match_results | Tái dùng khi cùng đầu vào và phiên bản |
| Marker | Redis `product:<audience>:<owner>:<version>:<hash>` | Giá trị persisted, TTL 3.600 giây trong demo |

Demo đọc source và quyền trước khi trả kết quả lưu. Redis marker được ghi nhưng không phải nơi chứa result JSONB và không tự quyết định cache hit trong compute. Đây là khác biệt quan trọng giữa “dùng Redis” và “mọi kết quả được cache trong Redis”.

## 9. Redis Streams, outbox và thông báo

outbox_events ở DB nguồn gồm event id, aggregate type/id, event type/version, payload, attempts, created_at và published_at. Ghi trong transaction cùng nghiệp vụ. Publisher chọn hàng chưa publish, XADD vào stream jobportal.events.v1 rồi đánh dấu published.

Consumer dùng group riêng theo service, đọc message, kiểm processed_events, chạy handler và ACK. Có nhánh ghi failures và dead-letter sau ngưỡng. Tuy nhiên vòng đọc `>` không tự chứng minh pending cũ được reclaim và retry đầy đủ. Cần xem cơ chế phục hồi trước khi cam kết delivery toàn diện.

notifications lưu user_id/title/message/type/priority/is_read/read_at/link/metadata. processed_events dùng event_id chống xử lý trùng. Event có thể gửi lặp nếu Redis nhận mà transaction đánh dấu DB thất bại. Không gọi đây là exactly-once.

## 10. Studio và interview lưu cấu trúc nào?

Resume DB có `cv_studio_consents` với khóa user_id/purpose/notice_version, granted_at/revoked_at. `resume_documents` có source_resume_id FK cùng DB tới resumes, revision, schema_version, content JSONB và extraction_info. Khi document bị xóa, schema yêu cầu content NULL và title rỗng để không giữ lại nội dung/tên ở hàng tombstone.

`resume_document_reviews` giữ document_revision, scope_key, jd_hash, job_id, review_version, ui_language, degraded và result. Unique cache key gồm document/revision/scope/JD/review version/ngôn ngữ. Scope là resume, section hoặc item. Migration 003 thêm ràng buộc review section không gắn JD, để tránh trộn các phép đánh giá khác nhau.

Interview DB dùng migrations 001–007 cho sessions/quota, helper usage, history, Studio usage, job_skill_extractions và handoff. Tên cột chi tiết tra file SQL tương ứng. Review document thuộc resume_db, ngân sách AI/lease worker thuộc interview_db, upstream có thể có storage riêng ngoài repo và chưa thể suy schema của nó từ BFF.

## 11. Docker volume và file trên host

Trong profile demo, named volume postgres_microservices_data mount vào `/var/lib/postgresql/data`, redis_microservices_data vào `/data`, minio_microservices_data vào `/data`. Tên volume Docker thực có thể được thêm prefix project jobportal-product-demo. Đây là dữ liệu bền qua stop/recreate container khi giữ volume.

Redis cấu hình AOF, noeviction và giới hạn memory. AOF hỗ trợ phục hồi, nhưng không thay backup. Volume cũng không tự bảo vệ trước hỏng ổ hoặc xóa volume. Backup hoàn chỉnh phải xét DB metadata, object MinIO và artifact/config identities nhất quán. Không tự chạy script backup tên mysql để sao lưu stack PostgreSQL.

Model/tokenizer/calibration được bind-mount read-only từ host vào container matching. Bản release trên GitHub là nguồn phân phối inference, dataset/checkpoint nghiên cứu vẫn là file riêng. Image Docker cài mã và thư viện, không mặc nhiên chứa model nếu Dockerfile/volume chọn cung cấp từ host.

## 12. Tình huống dữ liệu để luyện bảo vệ

Job sửa làm input hash đổi và sự kiện đánh dấu embedding cũ. CV mới tạo một ID/object mới. Restart matching làm mất embedding cache RAM nhưng giữ match_results PostgreSQL. Marker Redis hết hạn không làm mất hàng result. Xóa object nhưng giữ metadata gây lỗi đọc file. Upload object xong mà INSERT thất bại có thể sinh object mồ côi vì transaction DB không bao trùm S3.

Hãy tự vẽ một cặp CV–JD với các khóa liên quan. Chỉ ra owner được kiểm ở API, input hash kiểm nội dung và model_version kiểm không gian biểu diễn/scoring. Ba loại kiểm tra này giải quyết ba vấn đề khác nhau.
