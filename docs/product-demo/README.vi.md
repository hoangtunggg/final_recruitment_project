# Demo sản phẩm tuyển dụng local

Hồ sơ này chạy giao diện React và backend thật, dữ liệu hư cấu trong volume riêng `jobportal-product-demo_*`. Không dùng tài khoản/người thật. Không được dùng điểm để tự động loại ứng viên.

## Khởi động

Tại thư mục repository, cần Docker Compose v2, Python 3 và bộ T0 đã có tại `ml-service/artifacts-e5/pretrained`. Kiểm tra RC1/model/tokenizer/calibration được chạy trước khi khởi động. Không tải model hoặc gọi AI API bên ngoài.

```bash
bash scripts/product-demo.sh start
```

Mở http://localhost:5173; gateway http://localhost:8088/health. Chỉ bind loopback. Lần đầu build các service từ lockfile; nếu chưa có image CPU, script build từ requirements đã pin. Nhánh build CPU từ máy trắng chưa được kiểm chứng trong lượt bàn giao này. Mạng cần thiết cho cài dependency/container, không cho inference. Không cần PyYAML để chạy compose đã sinh sẵn.

Script tạo `.env.product-demo.local` quyền 0600, ngẫu nhiên hóa JWT/internal/DB/S3 secrets, đã gitignore. Giữ nguyên file cùng các named volume khi khởi động lại; không xóa file rồi tái sử dụng database cũ. Không đưa nội dung file vào log/tài liệu. Có thể chỉnh cấu hình **trước lần chạy đầu tiên**. Không đổi port/origin tùy ý: demo hiện pin localhost:5173 và localhost:8088.

Tài khoản hoàn toàn hư cấu, mật khẩu chung **`DemoOnly!2026`**:

| Vai trò | Email |
|---|---|
| Ứng viên | candidate@demo.example.test |
| Employer | employer@demo.example.test |
| Admin | admin@demo.example.test |

Seeder chỉ bootstrap admin có email cụ thể trong database thuộc project demo; không có public admin-registration endpoint. Seeder idempotent, không xóa database. Fixture CV: `fictional-candidate.docx`; ID hiện tại: `fixtures.json`.

## Kịch bản trình diễn

1. Ứng viên đăng nhập, vẫn dùng trang tìm việc công khai. Vào `/dashboard#resumes`, tải PDF văn bản/DOCX tối đa 5 MB; thử đọc/chỉnh nội dung. Bản sửa là DOCX mới, không giữ bố cục và không thay CV của đơn đã nộp.
2. Tìm **Demo Data Engineer**, mở chi tiết, chọn CV, bấm **Phân tích CV**. Xem điểm hỗ trợ, bằng chứng kỹ năng, kinh nghiệm/cấp bậc và gợi ý. “Chưa đủ bằng chứng” không đồng nghĩa ứng viên thiếu kỹ năng. Điểm không phải xác suất được tuyển.
3. Lưu việc làm; mục đã lưu đồng bộ theo tài khoản qua PostgreSQL. Guest dùng localStorage riêng, không tự nhập lịch sử của người trước. Nộp đơn cùng CV, xem `/dashboard#applications`.
4. Employer vào `/employer/settings` để cập nhật công ty; tạo job, chờ admin duyệt, sửa/đóng job ở danh sách tin. Trang ứng viên theo từng job có **Phân tích và xếp hạng**, bằng chứng có thể mở rộng và liên kết xem hồ sơ. Tải CV, đổi trạng thái thủ công.
5. Admin vào `/admin/users`, `/admin/companies`, `/admin/jobs`. Quản lý người dùng, ẩn/hiện công ty trong danh bạ, duyệt/từ chối tin; xem thống kê từ backend. Khóa tài khoản và đổi vai trò vô hiệu hóa quyền của JWT cũ.

```bash
bash scripts/product-demo.sh ps
bash scripts/product-demo.sh logs --tail=30 matching-service
bash scripts/product-demo.sh stop
```

Không dùng `down -v`, prune hoặc reset DB. Lệnh stop giữ dữ liệu. Các volume cũ của hệ thống khác không thuộc project này. Stack nghiên cứu cũ đã dừng matching/gateway để nhường RAM; PostgreSQL/Redis cũ giữ nguyên.

## Kiểm thử / tái lập

```bash
python3 scripts/verify-product-invariants.py
python3 scripts/test-product-api.py
npm run build
# Dùng Python environment có pytest, không cần model/GPU:
python -m pytest -q ml-service/test_e5_metrics_v2.py \
  microservices/matching-service/test_contract.py \
  microservices/matching-service/test_product_memo.py
```

Environment đã dùng trong lượt kiểm chứng là `/tmp/jobportal-perf-tests/bin/python`; Python hệ thống hiện không có pytest. Không coi lệnh pytest là đã chạy bằng Python hệ thống.

HTTP test chỉ gọi localhost và tạo fixture hư cấu. Có bước khởi động lại user/application service để kiểm tra persistence. Không chạy đồng thời test này với browser E2E vì chúng chia sẻ service.

Playwright CLI (sau khi stack đã healthy):

```bash
bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=product open http://localhost:5173 --config=microservices/matching-service/research_playwright.json
bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=product snapshot
bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=product run-code "$(cat scripts/product-browser-candidate.js)"
bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=product snapshot
bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=product run-code "$(cat scripts/product-browser-employer.js)"
bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=product snapshot
bash /home/htung/.codex/skills/playwright/scripts/playwright_cli.sh -s=product run-code "$(cat scripts/product-browser-admin-responsive.js)"
```

Browser scripts chạy lần lượt, không mock API; tài khoản mới có email `@example.test`. Điều chỉnh executablePath Chromium trong config khi chạy máy khác. Không dùng config E2E mặc định trỏ API staging. Ảnh tại `output/playwright/product-*`; kết quả đã thực thi và giới hạn tại `ml-service/artifacts-e5/product-demo-v1/`.

## Phạm vi và giới hạn

- Đây là demo nghiên cứu dữ liệu **SYNTHETIC_RESEARCH_LIMITED**. **DATASET_BLOCKED** giữ nguyên. Không suy diễn metric development thành độ chính xác tuyển dụng ngoài đời.
- T0 pretrained, hybrid/hard cap/calibration giữ nguyên. Ordered-batch memo chỉ dùng trong một request, bảo toàn thứ tự và batch size. PostgreSQL lưu kết quả, Redis giữ marker không chứa CV; kết quả được lấy theo owner, model/scoring/calibration và hash nội dung nguồn mới đọc từ domain service.
- Production `CVJD_MATCHING_ENABLED=false`. Demo adapter có hai guard riêng `CVJD_PRODUCT_DEMO_ENABLED=true` và `DEPLOYMENT_SCOPE=isolated-fictional-local`. Không sửa/relabel production quality gates. Neural Spearman chỉ là metric nghiên cứu lịch sử, không là tiêu chí chấp nhận demo sản phẩm.
- Ranking tối đa 20 hồ sơ mới nhất theo job; hiển thị giới hạn, không gọi đó là xếp hạng toàn bộ khi có nhiều hơn 20. Danh sách job để scope employer hiện tối đa 100 job, phù hợp demo nhỏ.
- CV scan cần OCR; không hỗ trợ `.doc`, không suy diễn bằng chứng. Bản sửa lưu thành CV mới; ứng viên tự chọn bản để nộp/phân tích.
- Phỏng vấn hội thoại/voice/Google sign-in là chức năng tùy chọn lịch sử, không cấu hình trong profile offline này và không thuộc acceptance CV–JD. Không có external AI inference API. Những đường dẫn lịch sử liên quan vẫn có thể xuất hiện trên UI; không trình diễn như chức năng đã hoạt động local.
- Chưa kiểm chứng triển khai production, tải nhiều người, cold build CPU trên máy trắng, đồng bộ saved-items khi chỉnh đồng thời nhiều tab. Không có CI/CD, commit hoặc push.

Xem [kiến trúc và API](ARCHITECTURE_AND_API.vi.md) và báo cáo kiểm chứng để biết chính xác test đã/chưa chạy.
