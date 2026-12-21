# Phỏng vấn, giọng nói và CV Studio

Phần này bổ sung để hiểu toàn repo microservices. Repo chứa frontend và BFF tích hợp. ai-service và voice-service xử lý AI upstream thuộc repo khác. Tài liệu đọc mã, không xác nhận các upstream đang hoạt động.

## 1. Ranh giới trách nhiệm

Frontend → API gateway → interview-service → ai-service hoặc voice-service. Interview-service còn gọi resume-service để đọc document và consent. Dữ liệu phiên/lịch sử lưu trong interview_db. Document, review và consent lưu trong resume_db.

BFF là backend phục vụ nhu cầu frontend. Nó kiểm tra quyền, quota, payload và lưu kết quả, thay vì proxy mọi đường dẫn. Browser gửi JWT người dùng, internal token upstream được gắn ở server.

## 2. Bản đồ file

| File/nhóm | Trách nhiệm |
|---|---|
| pages/interview/InterviewPage.jsx | Ghép setup, phiên và giao diện tương tác. |
| InterviewHistoryPage, InterviewHistoryDetailPage, InterviewRoadmapPage | Danh sách phiên, kết quả và lộ trình. |
| hooks/useInterviewSession.js | Điều phối phiên. |
| useInterviewSetup, useInterviewTurns, useInterviewQuestionStream | Đầu vào, lượt và streaming. |
| useInterviewChat, useInterviewClock, useInterviewResult | State hiển thị, đồng hồ, kết quả. |
| useInterviewVoice, useInterviewRecorder, useInterviewVoiceAnswer | Microphone, ghi âm và tương tác giọng nói. |
| services/interviewApiClient.js | URL, header, JSON/form và request nền. |
| services/interview-sse.js | Ghép dữ liệu mạng và phân tích event SSE. |
| interview-service/src/server.js | Route phiên, auth, quota và mount Studio. |
| session-store.js | Quyền sở hữu session và ngân sách sử dụng. |
| upstream-proxy.js | Allowlist, internal token, timeout và stream/buffer. |
| history-store, history-routes, history-answers | Chuẩn hóa và lưu/đọc report, answers. |
| previous-roadmap.js | Dựng previous roadmap từ dữ liệu server. |
| src/pages/cv-studio/ | Trang danh sách, biên tập tài liệu và entry point Studio. |
| hooks/useStudio*.js, useSectionReview.js, useSuggestionFlow.js | State và workflow Studio. |
| utils/resume-studio/ | Biến đổi dữ liệu, validation, JD, consent và scope ở client. |
| services/studioService.js | API documents, consent, parse, review và các nhánh Studio. |
| resume-service/src/studio/ | Lưu document, consent, review, router public/internal và events. |
| interview-service/src/cv-studio/ | Điều phối review, JD, hints, quota, handoff và worker. |

## 3. Vòng đời phiên phỏng vấn

Start được khai báo riêng ở `/api/interviews/ai/start`. BFF kiểm tra vai trò, ngân sách và các điều kiện handoff nếu có. ID phiên upstream được liên kết với user. Next-turn và finalize phải kiểm tra session_id thuộc người gửi.

Finalize buffer phản hồi để lưu báo cáo. Những answers do browser gửi được tách khỏi payload upstream và chuẩn hóa trước khi lưu. previous_roadmap từ browser không được tin trực tiếp, server dựng lại từ database của mình. Hệ thống luyện tập có thể nhận câu trả lời do client khai báo, nên không suy diễn rằng việc lưu answers tự chứng minh người dùng đã nói nguyên văn như vậy.

## 4. SSE và giọng nói

SSE truyền event từ server qua phản hồi HTTP. Một chunk byte không nhất thiết là một event. interview-sse.js dùng decoder và buffer, xử lý event lỗi, chờ done và báo stream_cut khi kết nối kết thúc sớm. Client gửi lượt tiếp theo bằng request riêng, khác một kết nối WebSocket hai chiều.

Microphone cần quyền của browser. Khi stop hoặc rời trang, cần giải phóng media tracks và state liên quan, không chỉ ngừng đồng hồ. Học các hook Recorder/Voice cùng test voice-stop để hiểu race giữa thao tác dừng, transcription và lượt trả lời mới.

Proxy có thể stream SSE/audio để giảm thời gian chờ đầu tiên. Với streamed call, đóng tab có thể abort upstream. Finalize buffered có thể tiếp tục để lưu history. Không thể khẳng định mọi call đều dừng ngay hoặc mọi timeout đều có nghĩa upstream chưa tiêu tài nguyên.

## 5. Allowlist, quota và lỗi upstream

upstream-proxy.js chỉ cho các method/path được khai báo. Start/next-turn/finalize có handler riêng, không nằm trong passthrough chung để tránh đi vòng ownership hoặc quota. URL upstream lấy từ cấu hình server, không nhận URL đích tùy ý của browser.

Quota phiên và helper là các ngân sách khác nhau. Một số nhánh hoàn quota khi chắc request chưa gửi đến upstream. Không hoàn mọi lỗi vì timeout vẫn có thể xảy ra sau khi AI đã tính. Khi upstream trả 401/403 do internal token sai, BFF trả 502 upstream_misconfigured để frontend không nhầm với hết phiên người dùng rồi logout.

## 6. Studio document khác tệp CV

Tệp CV nằm ở luồng upload/download. Studio document là dữ liệu có cấu trúc để chỉnh sửa theo section/item và gắn review. Resume-service giữ dữ liệu bền vững. Interview-service xử lý AI Studio vì đang đóng vai BFF dùng chung upstream. Không nhầm review AI Studio với điểm hybrid E5.

Parse/rewrite có thể trả dữ liệu gợi ý mà không tự lưu CV. Cần trace từng handler để phân biệt kết quả AI, review đã lưu và thao tác user chấp nhận sửa. Việc hiển thị một đề xuất không đồng nghĩa văn bản nguồn đã thay đổi.

## 7. Consent và quyền dữ liệu

Consent gắn với purpose và notice version. Mục đích cv_studio và interview_handoff riêng biệt. Khi grant, version client phải đúng hiện hành. Đồng ý một mục đích không tự cấp quyền mọi mục đích sau đó.

Studio kiểm tra flag, consent, quota, gọi AI rồi kiểm tra consent lại trước khi trả hoặc lưu kết quả theo flow. Nếu user thu hồi trong lúc chờ, một kết quả upstream thành công vẫn có thể bị giữ lại. Resume-service cho thu hồi consent và các thao tác xóa/đọc theo điều kiện ngay cả khi tính năng ghi mới tắt, để người dùng còn kiểm soát dữ liệu.

## 8. Scope và freshness của review

review-scope.js quy định `resume`, `section:<section>` và `item:<section>:<id>`. Danh sách section và grammar được validate. Scope tránh lưu review một mục thành review toàn CV.

Khi document hoặc JD thay đổi, review cũ không mặc nhiên còn đúng. Hash, phiên bản nội dung, phạm vi và phiên bản bộ review được kiểm tra theo flow trong review-freshness/store. Có review_id không đủ để xác nhận kết quả hiện hành. Hints có cờ và consent riêng, không tự ghi vào CV; không suy mọi thao tác Studio đều tiêu cùng quota.

## 9. Worker JD

jd-extraction-worker.js chỉ chạy khi Studio và cờ worker bật. Worker claim một hàng chờ bằng lease 60 giây rồi đọc job hiện tại và so hash. Mỗi nội dung có tối đa ba lần thử AI và ngân sách ngày. Token lease giúp chỉ worker còn quyền hoàn tất được ghi kết quả.

Nếu job đổi, worker cập nhật tham chiếu nội dung thay vì ghi extraction cũ lên job mới. Nếu lease hết hạn và worker khác nhận, kết quả đến trễ của worker cũ phải bị loại. Cần phân biệt lease xử lý công việc với JWT xác thực người dùng. Quan sát pending/failed/attempts/reclaimed để hiểu worker thay vì chỉ xem HTTP health.

## 10. Handoff và cờ tính năng

Chuyển từ review sang phỏng vấn cần review thuộc user, còn hợp lệ và consent đúng purpose. Handoff có flag frontend, flag backend, capabilities upstream và notice version. Reconciler xử lý liên kết khi consent thay đổi. Không bật cờ chỉ để hiện nút khi schema hoặc upstream chưa hỗ trợ.

CV_STUDIO_ENABLED mở nhóm tính năng; JD/SECTION_REVIEW/HINTS/WORKER có cờ riêng. `components/cv-studio/cv-studio-flag.js` là nơi đọc cờ client. Frontend hiển thị không thay kiểm tra server. Product-demo không tự cung cấp đầy đủ upstream Studio/phỏng vấn.

## 11. Câu hỏi bổ sung 53–64

**53. Repo này chạy toàn bộ AI được không?** E5 chạy local khi đủ artifact. Những thao tác khác cần ai-service/voice-service ở repo khác.

**54. BFF thêm giá trị gì ngoài proxy?** Ownership, quota, chuẩn hóa payload, history và consent. Đổi lại thêm dependency và độ trễ.

**55. User đoán session ID thì sao?** Handler next-turn/finalize/history kiểm tra chủ sở hữu trước khi xử lý.

**56. Vì sao không proxy mọi path?** Các route ảnh hưởng phiên hoặc ngân sách phải qua handler kiểm soát riêng, allowlist giảm bề mặt gọi upstream.

**57. User revoke giữa request thì sao?** Flow kiểm tra consent lần nữa, không chỉ dựa vào điều kiện trước lúc AI chạy.

**58. Flag có thay consent không?** Flag là trạng thái cung cấp tính năng. Consent là sự đồng ý theo mục đích. Còn phải có auth và ownership.

**59. Review section có dùng làm review toàn CV được không?** Scope được lưu và kiểm tra riêng, UI phải thể hiện đúng phạm vi.

**60. Hash JD để làm gì?** Tránh trả hoặc lưu extraction/review của một nội dung khác với job hiện tại.

**61. Lease có ích gì khi worker crash?** Sau hạn, worker khác có thể nhận. Token ngăn worker cũ hoàn tất muộn ghi đè kết quả.

**62. Đóng tab có bảo đảm không mất tài nguyên AI?** Abort hỗ trợ hủy, nhưng phụ thuộc thời điểm upstream nhận hủy. Finalize buffered có hành vi tiếp tục khác stream.

**63. SSE done có nghĩa đã lưu DB chưa?** Tùy hợp đồng route. Truyền event kết thúc và transaction lưu lịch sử là hai bước cần kiểm tra riêng.

**64. Nhóm tự làm model sinh câu hỏi ở đây không?** Repo đang tích hợp qua URL upstream. Trình bày đóng góp đúng phạm vi frontend/BFF/quota/history, chỉ nhận phần AI upstream khi có mã và bằng chứng tương ứng.

## 12. Bài tự kiểm tra

Vẽ vòng đời start/next-turn/finalize với các điểm auth, quota, owner và internal token. Vẽ flow review khi consent bị thu hồi ở giữa. Cuối cùng đặt hai worker cạnh tranh một JD rồi cho nội dung đổi, giải thích kết quả nào được ghi theo hash/token. Các bài này buộc hiểu trạng thái và lỗi thay vì chỉ thuộc tên file.
