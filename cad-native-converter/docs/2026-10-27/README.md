# Kế hoạch tiếp tục ngày 2026-10-27

Đây là nơi theo dõi tập trung **toàn bộ việc còn mở** và yêu cầu mới của người dùng cho ngày 27/10. Lượt bàn giao này chỉ rà soát và viết tài liệu; chưa triển khai socket hoặc sửa các lỗi mới. Các báo cáo ngày 24–25/10 giữ nguyên ngày và phạm vi bằng chứng của chúng.

## Đọc theo thứ tự

1. [Audit đã làm, còn thiếu và phần cần kiểm chứng lại](01-audit.md).
2. [Plan chi tiết các yêu cầu mới](02-new-requests.md).
3. [Thiết kế WebSocket FE/BE theo user](03-user-job-websocket.md).
4. [Backlog tổng hợp từ tất cả plan cũ](04-consolidated-backlog.md).
5. [Thứ tự thực hiện, kiểm chứng và bàn giao cuối ngày](05-execution-and-handoff.md).

## Ưu tiên

| Đợt | Việc | Trạng thái lúc bàn giao |
|---|---|---|
| Chuẩn bị | D00: source/version/job/build/ROI, fixture và ảnh chuẩn | Chưa làm cho bộ yêu cầu mới |
| Ưu tiên ngay | D05 pan; D01 WebSocket và ngừng poll liên tục | Chưa sửa |
| Hiển thị | D02 PDF thiếu nội dung/layer; D03 nền; D06 ký hiệu X; D08 Properties | Chưa sửa theo ảnh mới |
| Hình học/UI | D04 độ dày; D09 đường cong; D07 thao tác node con | Chưa hoàn tất |
| Tồn đọng lớn | B01–B13 trong backlog tổng hợp | Partial hoặc chưa triển khai |

Đây là thứ tự xử lý, **không phải cam kết hoàn tất tất cả trong một ngày**. D02/D04/D09 và các codec/writer có thể cần nhiều đợt; ghi phần đã đạt và phần còn thiếu khi dừng.

## Quy tắc tiếp tục dành cho agent

- Bắt đầu từ thư mục này, đọc `AGENTS.md` hiện hành và kiểm tra working tree. Không reset/stage/commit các thay đổi của người dùng. Không tự suy ra toàn bộ plan đã xong từ số test pass.
- Các ID D00–D09 là đầu việc mới; B01–B13 gom phần còn lại. ID của plan cũ là tham chiếu, không tạo một implementation thứ hai cho cùng lỗi.
- `todo`: chưa triển khai; `partial`: có code nhưng chưa đủ gate; `recheck`: từng có bằng chứng subset nhưng ảnh mới yêu cầu kiểm chứng lại; `done`: có code + regression phù hợp + bằng chứng trực tiếp đúng scope.
- Không coi “31/31 có bản xem” là “31/31 đầy đủ layer/geometry”. PDF chuyển đổi thành công vẫn có thể thiếu nội dung. Không bật full codec hoặc DWG writer bằng cách đổi capability/đuôi file.
- Không hardcode tên file, handle, màu hoặc tọa độ ảnh để làm một vùng trông đúng. Giữ nguồn immutable, native identity/units/OCS/WCS và đúng version active.
- Giữ converter Python hiện tại làm BE, MongoDB cho record nhỏ, MinIO cho nguồn/metadata/artifacts. Không thêm `cad-api` Node service, CAD SDK hay converter ngoài. Dependency runtime mới phải được ghi rõ trước khi thêm.
- Rebuild file chỉ chạy version active; rebuild version chạy bản được chọn; giữ source/version/job/key và settings theo hợp đồng hiện có. WebSocket phải nhận biết các lần rebuild của cùng job ID.
- Mọi chuỗi UI mới có đủ 9 locale; API docs cập nhật sau khi route/protocol thực sự chạy. Không để nút docs Execute cho tính năng chưa có runtime.
- Khi một đầu việc đạt gate: ghi report nhỏ trong `finish/` của thư mục này, evidence trong `evidence/`, cập nhật bảng trạng thái. Không chuyển cả backlog vào finish vì đóng được một task.

## Nguồn lịch sử giữ nguyên

Các file plan 01–25 ở cấp `docs/` là thiết kế/tham chiếu và lịch sử. **Phần chưa xong đã được gom vào backlog ngày này**, không di chuyển hàng loạt tài liệu gốc làm hỏng liên kết. `docs/finish/` cũ vẫn là các mốc subset, không phải chứng nhận full fidelity.

Không lưu password, cookie, token, presigned URL hoặc profile đăng nhập vào plan/evidence. Link bản vẽ và file ID không thay thế quyền truy cập khi kiểm thử.
