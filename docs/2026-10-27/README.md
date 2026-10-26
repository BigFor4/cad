# Kế hoạch tiếp tục ngày 2026-10-27

Đây là nơi theo dõi tập trung **toàn bộ việc còn mở** và yêu cầu mới của người dùng cho ngày 27/10. Đã thực thi các sửa chữa subset trong đợt này; trạng thái và giới hạn hiện tại ở bảng dưới và [báo cáo kiểm chứng](finish/implementation.md). Ngày chạy thực tế là 26/10; tên folder 27/10 giữ theo yêu cầu kế hoạch. Các báo cáo ngày 24–25/10 giữ nguyên ngày và phạm vi bằng chứng của chúng.

## Đọc theo thứ tự

1. [Audit đã làm, còn thiếu và phần cần kiểm chứng lại](01-audit.md).
2. [Plan chi tiết các yêu cầu mới](02-new-requests.md).
3. [Thiết kế WebSocket FE/BE theo user](03-user-job-websocket.md).
4. [Backlog tổng hợp từ tất cả plan cũ](04-consolidated-backlog.md).
5. [Thứ tự thực hiện, kiểm chứng và bàn giao cuối ngày](05-execution-and-handoff.md).

## Trạng thái sau thực thi

| ID | Trạng thái | Phạm vi đã kiểm chứng / phần tiếp tục |
|---|---|---|
| D00 | done cho ECS/PDF mẫu | SHA/version/job, ảnh cùng camera, native identity và fixture |
| D01 | done cho single API instance | Owner-room WS, auth/Origin/logout, reconnect/snapshot, revision rebuild; không poll liên tục. Broker nhiều replica chưa có |
| D05 | done | Input chuột thật giữ tỷ lệ khi pan/double-middle; wheel zoom |
| D06 | done cho vùng X/A/1 ECS | Native Middle alignment, layer ATTRIB và CANNOSCALE 1:100; đối chiếu viewer và PDF xuất mở độc lập. Chưa mọi annotation class/version |
| D07 | partial | Eye/fit leaf và INSERT group, stable identity và giữ trạng thái con/undo đã có; còn QA đủ instance/tiled unload-reload và native GROUP/filter theo B01 |
| D02 | partial | Mẫu PDF phục hồi paint order, nền giấy và stroke style; còn XObject/font/clipping/OCMD, per-page omissions |
| D03 | partial | Workspace tối, source ink tách display ink, PDF/SVG paper rule giữ fill thật; còn toàn bộ mask/theme/import profiles |
| D04 | partial | Lineweight và width giữ qua view/DXF/SVG/PDF subset; còn CTB/STB, mọi join/cap/dash và layout/plot scale |
| D08 | partial | Màu source, native WCS anchor, tên layer + edit/undo đã kiểm; còn đầy đủ rotation/units/BYBLOCK/multi-select/nested edits |
| D09 | partial | Cubic SVG/PDF, control-point NURBS + DXF SPLINE, tối ưu tessellation; còn fit-only/discontinuous spline và chứng minh sai số toàn miền |
| B01–B13 | tiếp tục mở | Không đổi các codec/writer lớn thành done; xem backlog tổng hợp |

[Báo cáo chi tiết, lệnh kiểm chứng và phần còn lại](finish/implementation.md) · [Kết quả máy đọc](evidence/verification.json) · [31 file corpus](evidence/corpus-api.json).

Chỉ đóng các scope được ghi rõ. 31/31 có bản xem không chứng minh 31/31 đủ layer/geometry, và PDF model-fit chưa phải bản plot gốc.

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
