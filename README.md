# HireReady

HireReady là nền tảng tuyển dụng gồm giao diện React, các dịch vụ nghiệp vụ Node.js/Express và dịch vụ đối sánh CV–JD bằng Multilingual E5 Small chạy cục bộ trên CPU.

Repository hiện tổ chức theo kiến trúc microservices với PostgreSQL/pgvector, Redis và MinIO. Bản trình diễn dùng dữ liệu hư cấu, có tài khoản ứng viên, nhà tuyển dụng và quản trị viên. T0 pretrained là model mặc định. T1–T3 là các checkpoint nghiên cứu tùy chọn.

## Chạy nhanh bản trình diễn

Cần Git, Bash, Python 3.10+ và Docker Engine có Docker Compose v2. Trên Windows, dùng WSL2. Cần Internet cho lần tải model/build image đầu tiên và để trống cổng 5173, 8088. Máy 8 GB RAM cần dành tài nguyên cho stack và hạn chế các workload nặng chạy đồng thời.

```bash
git clone --branch docs/thesis-defense-guide https://github.com/hoangtunggg/final_recruitment_project.git
cd final_recruitment_project
bash scripts/product-demo.sh start
bash scripts/product-demo.sh ps
curl -fsS http://localhost:8088/health
```

Mở [giao diện tại localhost:5173](http://localhost:5173). Gateway ở [localhost:8088](http://localhost:8088).

Lần đầu, script thực hiện các bước sau.

1. Tạo secrets local trong `.env.product-demo.local`.
2. Tải gói T0 còn thiếu từ GitHub Releases và xác minh SHA-256.
3. Build image matching CPU nếu chưa có, build và khởi động stack.
4. Tạo các tài khoản, công ty, job và CV hư cấu để trình diễn.

Không cần cài PyTorch trên host để chạy demo Docker. Nạp model và suy luận dùng tệp cục bộ sau bước chuẩn bị.

### Tài khoản demo

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Ứng viên | candidate@demo.example.test | DemoOnly!2026 |
| Nhà tuyển dụng | employer@demo.example.test | DemoOnly!2026 |
| Quản trị viên | admin@demo.example.test | DemoOnly!2026 |

Đây là tài khoản hư cấu cho môi trường local. Giữ `.env.product-demo.local` cùng các named volume khi khởi động lại để thông tin kết nối không lệch với database đã tạo.

```bash
bash scripts/product-demo.sh logs --tail=30 matching-service
bash scripts/product-demo.sh stop
# Khởi động lại các container đã có
bash scripts/product-demo.sh start
```

`stop` giữ dữ liệu. Tránh `down -v` hoặc xóa named volume khi cần giữ các tài khoản và hồ sơ demo. Xem [hướng dẫn chạy cho nhóm](docs/product-demo/TEAM_SETUP.vi.md) và [kịch bản demo](docs/product-demo/README.vi.md).

## Chức năng theo vai trò

| Vai trò | Chức năng chính |
|---|---|
| Khách | Tìm/lọc việc, xem công ty và chi tiết tin, đăng ký, đăng nhập |
| Ứng viên | Quản lý CV PDF/DOCX, chọn mặc định, lưu việc, nộp và theo dõi đơn, phân tích CV với JD |
| Nhà tuyển dụng | Quản lý công ty và tin, xem hồ sơ theo job, tải CV được cấp quyền, xếp hạng và cập nhật trạng thái đơn |
| Quản trị viên | Quản lý tài khoản, trạng thái doanh nghiệp, duyệt và quản lý tin |
| Module tùy chọn | Phỏng vấn AI/giọng nói, lịch sử và CV Studio khi đủ cờ, migration và upstream |

Giao diện có tài nguyên Việt/Anh, theme sáng/tối và các bố cục responsive. Kết quả matching hiển thị điểm cùng đoạn bằng chứng, phân biệt yêu cầu chưa đủ căn cứ với phát biểu mâu thuẫn.

### Kịch bản CV–JD

1. Ứng viên mở job, chọn một CV và bấm **Phân tích CV**.
2. Đọc bằng chứng theo kỹ năng và yêu cầu. Có thể bổ sung nội dung CV thành một bản DOCX mới.
3. Ứng viên nộp hồ sơ, theo dõi đơn trong dashboard.
4. Employer mở danh sách ứng viên của job mình sở hữu và bấm **Phân tích và xếp hạng**.
5. Employer kiểm tra CV/bằng chứng trước khi đổi trạng thái đơn.

Ranking demo xử lý tối đa 20 đơn mới nhất của job. Điểm AI hỗ trợ xem xét và không tự từ chối ứng viên.

## Kiến trúc

```mermaid
flowchart TD
    UI[React và Vite] --> GW[Nginx API gateway]
    GW --> ID[identity-service]
    GW --> US[user-service]
    GW --> CO[company-service]
    GW --> JO[job-service]
    GW --> RE[resume-service]
    GW --> AP[application-service]
    GW --> NO[notification-service]
    GW --> MA[matching-service FastAPI và E5]
    ID & US & CO & JO & RE & AP & NO --> PG[PostgreSQL theo từng database dịch vụ]
    MA --> V[matching_db và pgvector]
    RE & AP --> S3[MinIO]
    JO & RE & AP --> OUT[Outbox PostgreSQL]
    OUT --> RD[Redis Streams]
    RD --> NO
    RD --> MA
```

Mỗi dịch vụ sở hữu database/user PostgreSQL riêng trong cùng instance của stack. Dịch vụ giao tiếp đồng bộ qua HTTP và truyền các thay đổi bằng outbox/Redis Streams. Middleware xác minh JWT, trạng thái tài khoản hiện tại, vai trò và quyền sở hữu đối tượng.

| Công nghệ | Vai trò |
|---|---|
| React, React Router, Vite | Giao diện, route và công cụ phát triển/build |
| Tailwind CSS, i18next | Thành phần giao diện và đa ngôn ngữ |
| Express và bộ shared service kit | API nghiệp vụ, auth, transaction, event và lỗi |
| FastAPI, PyTorch CPU, Transformers | Suy luận E5 và tính điểm |
| PostgreSQL + pgvector | Dữ liệu nghiệp vụ, vector 384 chiều và kết quả |
| MinIO | Tệp CV và media riêng tư |
| Redis | Streams và marker cache |
| Docker Compose, Nginx | Khởi tạo stack và định tuyến API |

### Dữ liệu lưu ở đâu?

- PostgreSQL giữ users, profiles, companies, jobs, applications, metadata CV và kết quả matching JSONB.
- MinIO giữ bytes PDF/DOCX. PostgreSQL giữ owner, tên tệp, loại, object key và content hash.
- `matching_db.e5_embeddings` lưu vector tài liệu. `match_results` lưu điểm và bằng chứng theo cặp CV/JD, phiên bản và hash đầu vào.
- Redis giữ sự kiện và marker cache. Nội dung kết quả demo nằm trong PostgreSQL.
- Trọng số model, tokenizer, calibration và dataset nghiên cứu là tệp artifact riêng, không phải tensor lưu trong database nghiệp vụ.
- Các named volume của PostgreSQL, Redis và MinIO giữ dữ liệu khi container được dừng/tạo lại.

Xem [tài liệu schema và vòng đời dữ liệu](docs/do-an/07-Luu-tru-DB-MinIO-Redis-va-artifact.md).

## Model E5 và dữ liệu nghiên cứu

[Tải model từ GitHub Releases e5-inference-v1](https://github.com/hoangtunggg/final_recruitment_project/releases/tag/e5-inference-v1).

| Model | Mục đích | Runtime mặc định |
|---|---|---|
| T0 | Multilingual E5 Small pretrained | Có |
| T1 | LoRA cấp tài liệu | Không |
| T2 | LoRA cấp yêu cầu | Không |
| T3 | LoRA đa nhiệm | Không |

```bash
# Kiểm tra T0 đã cài, không tải thêm
python3 scripts/e5-demo.py --offline T0
# Tải checkpoint nghiên cứu T2 hoặc cả bốn gói
python3 scripts/e5-demo.py T2
python3 scripts/e5-demo.py all
```

T0 nằm tại `ml-service/artifacts-e5/pretrained/`. Calibration nằm trong `ml-service/artifacts-e5/final-candidate/`. Các gói T1–T3 là model đã merge ở epoch 10 của run-002, không gồm optimizer state để tiếp tục training. Script đối chiếu mã băm theo `scripts/e5-assets.json`, giữ tệp hiện có nếu phát hiện nội dung khác. Không cần Git LFS.

E5 mã hóa yêu cầu và đoạn CV thành vector, tìm các đoạn liên quan rồi kết hợp điểm yêu cầu với quy tắc kỹ năng và giới hạn điểm theo mâu thuẫn. Chức năng hiển thị là chỉ số phù hợp theo pipeline, không phải xác suất được tuyển.

Dataset nguồn được ghi nhận trong [DATASET.md](ml-service/DATASET.md) là [candidate-matching-synthetic](https://huggingface.co/datasets/michaelozon/candidate-matching-synthetic). Các nhãn và biến thể được tổng hợp/xây dựng bằng quy tắc. Dữ liệu thật có quyền sử dụng vẫn là phần cần bổ sung trước khi suy rộng kết quả.

Trong báo cáo development 576 ca/64 nhóm, T0 sau hard cap có Macro F1 0,925206; T2 epoch 5 đạt 0,925183. T2 epoch 10 có kết quả lựa chọn bằng chứng cao hơn trong phép thử 253 bộ ba, nhưng chưa chứng minh vượt T0 về matching tổng thể. T0 tiếp tục là baseline. Số liệu trong thư mục `simulation` là mô phỏng.

Production `CVJD_MATCHING_ENABLED=false`. Demo dùng adapter và guard riêng cho dữ liệu hư cấu. Các artifact benchmark đã khóa không được dùng lại để tuning.

## Phỏng vấn và CV Studio

Các module này có frontend và BFF trong `interview-service`, kết hợp lưu document/consent tại `resume-service`. Một số tác vụ cần `ai-service` và `voice-service` từ repo AI riêng.

Cấu hình gồm `AI_SERVICE_URL`, `VOICE_SERVICE_URL`, internal token, feature flags và capabilities. Khởi động product demo không tự tạo đầy đủ upstream này. Google sign-in cũng cần cấu hình riêng. Xem [luồng phỏng vấn và CV Studio](docs/do-an/04-Phong-van-CV-Studio.md) trước khi bật hoặc trình diễn.

## Cấu trúc repository

```text
src/                         Frontend, pages, components, hooks, context, services, i18n
microservices/
  identity-service/          Định danh và tài khoản
  user-service/              Profile, saved items và thiết lập
  company-service/           Công ty
  job-service/               Tin tuyển dụng
  resume-service/            CV, document và consent
  application-service/       Đơn ứng tuyển
  notification-service/      Thông báo
  matching-service/          E5 adapter và lưu vector/kết quả
  interview-service/         BFF phỏng vấn và CV Studio
  shared/                    Auth, pool, transaction, outbox và các helper
  gateway/                   Nginx
  postgres/                  Khởi tạo database/user
  object-storage/            Image object storage
  contracts/                 Hợp đồng dịch vụ
ml-service/                  E5, training/evaluation và pipeline dữ liệu
notebooks/                   Các notebook Kaggle/Colab
scripts/                     Chạy demo, tải model, seed và kiểm tra
tests/unit/                  Kiểm thử logic frontend
e2e/                         Playwright
docs/product-demo/           Hướng dẫn vận hành demo
docs/do-an/                  Chương báo cáo và tài liệu nắm mã nguồn
ops/                         Cấu hình quan sát và vận hành
.github/workflows/           CI hiện có
```

Repo còn các tệp lịch sử ngoài cấu hình microservices. Hướng dẫn ở README này theo profile product demo và các compose microservices.

## API chính

| API | Chức năng |
|---|---|
| POST /api/auth/register, /login; GET /me | Đăng ký, đăng nhập, xác minh phiên |
| GET/PUT /api/users/profile | Hồ sơ cá nhân |
| GET/PUT /api/users/saved-items | Việc và công ty đã lưu |
| GET/POST /api/companies | Tra cứu/tạo công ty theo quyền |
| GET/POST /api/jobs; PUT /api/jobs/:id | Tra cứu/tạo/sửa tin theo quyền |
| GET /api/resumes; POST /upload; GET /:id/download | CV của người dùng |
| POST /api/applications; GET /api/applications?jobId=... | Nộp và xem đơn theo phạm vi quyền |
| GET /api/applications/:id/resume | Employer đọc CV qua đơn được cấp quyền |
| POST /api/matches/jobs/:jobId/resumes/:resumeId | Phân tích một cặp |
| POST /api/matches/jobs/:jobId/ranking | Xếp hạng các đơn của job |

Private endpoint nhận `Authorization: Bearer <token>`. Response Node thường là `{success,data}`, còn lỗi FastAPI có thể dùng `{detail}`. Xem [API và nghiệp vụ chi tiết](docs/do-an/06-Web-API-va-nghiep-vu.md).

## Phát triển và kiểm tra

Cài Node.js 22 để khớp môi trường CI hiện có. Khi đã có API local, có thể chạy frontend riêng.

```bash
npm ci
VITE_API_URL=http://localhost:8088 npm run dev
npm run lint
npm run test:unit
npm run build
python3 scripts/test_e5_demo.py
```

Tránh chạy hai frontend cùng cổng 5173. Lệnh Vite riêng không khởi động các backend và không tự bật matching UI.

Mỗi service Node có package/test riêng. Matching có test Python và các test metric trong `ml-service/`. CI hiện khai báo lint, unit, build và các job dịch vụ tại [.github/workflows/ci.yml](.github/workflows/ci.yml). Trạng thái PASS cần căn cứ lần chạy tương ứng.

`playwright.config.js` mặc định trỏ backend staging. Trước khi chạy E2E, đọc fixture và chỉ định `E2E_API_URL` cho môi trường đã chọn. E2E và `scripts/test-product-api.py` có thể tạo dữ liệu hoặc tác động dịch vụ, không phải kiểm tra chỉ đọc.

## Các profile triển khai

| Tệp | Phạm vi |
|---|---|
| compose.product-demo.yaml | Demo local hư cấu và E5 T0 |
| compose.microservices.yaml | Cấu hình microservices cơ sở |
| compose.microservices.team.yaml | Override mạng/cổng dùng trong nhóm |
| compose.microservices.staging.yaml | Tích hợp mạng edge và upstream AI |
| compose.microservices.production.yaml | Override TLS và tài nguyên production |
| compose.research.yaml | Harness nghiên cứu E5 |
| compose.performance.yaml | Override đo hiệu năng nghiên cứu |

Các override phải dùng cùng cấu hình cơ sở và biến môi trường tương ứng. Mẫu biến nằm ở [microservices/.env.example](microservices/.env.example). File cấu hình production không đồng nghĩa hệ thống đã được kiểm chứng production.

## Xử lý lỗi thường gặp

| Hiện tượng | Kiểm tra |
|---|---|
| Port 5173/8088 bị chiếm | Dừng đúng tiến trình/stack đang dùng port trước khi start |
| Tải model lỗi hoặc sai hash | Kiểm tra mạng, dung lượng và tệp hiện có; script giữ nguyên tệp khác nội dung |
| Compose báo thiếu biến | Dùng script product-demo hoặc truyền đúng env-file cho profile đã chọn |
| Database lỗi sau khi tạo lại env | Giữ secrets tương ứng với volume đã khởi tạo, tránh tạo mật khẩu mới cho DB cũ |
| CV trả 422 | Dùng PDF có lớp văn bản hoặc DOCX; PDF scan cần OCR |
| Matching trả 503 | Kiểm tra health, log, model và dependency; có thể đang bận |
| AI phỏng vấn/Studio không sẵn sàng | Kiểm tra upstream, token, flags, capabilities và migration |
| Token còn hạn nhưng bị từ chối | Kiểm tra tài khoản hiện tại, role và quyền đối tượng |

## Tài liệu học và báo cáo

- [Bắt đầu với bản đồ toàn repo](docs/do-an/00-Ban-do-repo-microservices.md).
- [Ý nghĩa file web và luồng gọi](docs/do-an/05-Web-y-nghia-file-va-luong-goi.md).
- [Lưu trữ PostgreSQL, MinIO, Redis và artifact](docs/do-an/07-Luu-tru-DB-MinIO-Redis-va-artifact.md).
- [Model local, dataset và fine-tuning](docs/do-an/08-AI-local-dataset-va-finetune.md).
- [Danh mục tài liệu ôn bảo vệ](docs/do-an/README-on-bao-ve.md).
- [Kiến trúc và API demo](docs/product-demo/ARCHITECTURE_AND_API.vi.md).

Phạm vi đã có bằng chứng là bản trình diễn nghiên cứu và các báo cáo kiểm thử lưu theo lần chạy. Cold build toàn stack trên một máy hoàn toàn mới, chất lượng tuyển dụng thực tế và tải production cần được kiểm chứng riêng.
