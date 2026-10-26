---
name: plan-project-changes
description: Lập hoặc cập nhật kế hoạch thay đổi dự án dựa trên code, yêu cầu mới và bằng chứng đã làm; audit trạng thái, gom backlog theo ngày và bàn giao việc còn mở. Dùng khi yêu cầu lên plan, rà soát plan cũ hoặc chuẩn bị làm tiếp ngày sau; không tự biến yêu cầu sửa code trực tiếp thành chỉ viết tài liệu.
---

# Lập kế hoạch thay đổi dự án

Tạo kế hoạch mà agent sau có thể thực hiện từ repo, không cần đoán lại lịch sử hội thoại. Phân biệt yêu cầu sản phẩm, trạng thái code, bằng chứng kiểm thử và phần chưa xác minh.

## Phạm vi và nơi lưu

- Với yêu cầu plan/audit/bàn giao, đọc và viết tài liệu trong scope đó. Với yêu cầu triển khai, plan là bước hỗ trợ, không phải lý do dừng trước khi sửa. Giữ đúng thứ tự khi người dùng yêu cầu cả hai.
- Đọc `AGENTS.md` áp dụng, kiểm tra working tree và tìm entry point docs hiện hành. Không giả định checklist cũ nhất hoặc folder có tên ngày lớn nhất là nguồn mới nhất; xác minh qua README và yêu cầu người dùng.
- Dùng đường dẫn/ngày được chỉ định. Nếu cần folder theo ngày mà chưa có ngày, dùng ngày địa phương hiện tại và ghi rõ. Tách ngày kế hoạch tương lai khỏi ngày audit/bằng chứng; không đổi ngày báo cáo lịch sử để khớp folder mới.
- Giữ cấu trúc đang có. Plan nhỏ có thể chỉ cần một file; plan nhiều đầu việc tham khảo [references/plan-structure.md](references/plan-structure.md). Không mặc định tạo sáu tài liệu mỗi lần.

## Đối chiếu trước khi chia task

1. Tách yêu cầu mới thành triệu chứng, expected behavior, ràng buộc và ưu tiên. Gộp yêu cầu trùng nhưng giữ các ca nghiệm thu khác nhau; dùng lại quyết định đã chốt.
2. Đọc mục lục/checklist, plan liên quan, finish reports và evidence gần nhất; tìm code thực thi quyết định trạng thái. Proposal, enum, tên hàm và dấu tick không tự chứng minh runtime đúng.
3. Ghi mỗi kết luận cùng nguồn code/report/test/ảnh, scope và thời điểm. Đọc code không phải tái hiện lỗi; kết quả test cũ không phải test vừa chạy.
4. Phân biệt lỗi người dùng báo, giả thuyết, nhánh code xác nhận, test cũ/mới và live/independent verification. Nếu mâu thuẫn, ghi cần kiểm chứng lại thay vì chọn kết luận thuận lợi.
5. Theo dấu luồng dữ liệu/tương tác liên quan. Ảnh chưa rõ record/version/style/transform chỉ đủ mở task điều tra, chưa đủ chốt nguyên nhân.

Với converter/viewer CAD của workspace này, đọc [references/cad-project-context.md](references/cad-project-context.md). Không áp ràng buộc riêng CAD cho mọi phần mềm.

## Audit và gom backlog

| Trạng thái | Ý nghĩa |
|---|---|
| `todo` | Chưa triển khai |
| `investigating` | Đang xác định nguyên nhân/đầu vào |
| `partial` | Có implementation hoặc subset, chưa đủ gate |
| `recheck` | Từng đạt một scope nhưng lỗi/ảnh mới yêu cầu kiểm chứng lại |
| `done` | Đạt tiêu chí task trong scope ghi rõ, có bằng chứng phù hợp |
| `blocked` | Bước phụ thuộc thiếu dữ liệu/quyền/tài nguyên cụ thể; ghi điều kiện mở lại |

Đây là nhãn task trong tài liệu, không phải yêu cầu gọi tool thay đổi trạng thái goal.

- Tách mốc nhỏ đã đạt khỏi mục tiêu lớn còn mở. Tạo artifact, inventory layer, test auth pass và render đúng hình học là các gate khác nhau.
- Đối chiếu phần mở của tất cả plan liên quan. Gộp thành backlog hiện hành, ánh xạ ID cũ sang task mới để tránh bỏ sót hoặc triển khai hai lần.
- Không làm lại subset đã có vì checklist cũ chưa cập nhật; không đóng full feature vì subset đã pass. Mở `recheck` theo lỗi mới mà không phủ nhận kết quả lịch sử đúng scope.
- Giữ plan/report cũ làm tham chiếu, cập nhật entry point và câu trạng thái lỗi thời ở checklist hiện hành. Gom task không đồng nghĩa di chuyển hàng loạt file; nếu người dùng yêu cầu chuyển file thật, cập nhật liên kết sau khi chuyển.
- Chỉ đưa kết quả đã đạt vào `finish` theo convention repo, kèm evidence/scope/giới hạn. Viết xong plan không có nghĩa tính năng trong plan đã xong.

## Task có thể triển khai và nghiệm thu

Mỗi task cần vừa đủ: ID ổn định, ưu tiên/trạng thái, yêu cầu đáp ứng, triệu chứng/expected behavior, case/version/ROI nếu liên quan, căn cứ và giả thuyết, module/contract, bước điều tra/sửa, dependencies/invariants, đầu ra, acceptance đo hoặc quan sát được, verification và giới hạn/điều kiện đóng.

Không điền nguyên nhân, handle, số đo hoặc test result giả để lấp template. Phần chưa biết phải có bước thu bằng chứng. Không hardcode dữ liệu một ảnh để thay cho sửa nguyên nhân.

Với thay đổi FE/BE/worker/storage, xác định source of truth và contract: ownership, identity/version/revision, race/retry/reconnect, thời điểm publish, cache invalidation. Chỉ đưa chi tiết vận hành liên quan feature; không tự mở rộng thành đợt hardening khác scope.

## Thứ tự và bàn giao

- Ưu tiên theo tác động người dùng và dependency, không chỉ số plan cũ. Tách sửa nhỏ có căn cứ khỏi nghiên cứu/codec lớn.
- Kế hoạch ngày tiếp theo là thứ tự bắt đầu/phạm vi dự kiến, không hứa xong toàn bộ backlog trong ngày. Ước lượng nếu cần phải kèm giả định và bất định.
- Gate cần hành vi/ảnh thật thì lập live browser verification; interoperability/fidelity cần independent check phù hợp. Nếu chưa chạy, ghi rõ và hướng dẫn lần sau.
- Bàn giao entry point, task tiếp theo, fixture/evidence, phần chưa giải quyết và trạng thái môi trường/job đã quan sát. Không lưu credentials, cookie, token hay presigned URL.
- Ảnh chỉ có trong chat chưa phải fixture độc lập: ghi thiếu và đưa việc lưu reference được phép vào task chuẩn bị; không giả định agent sau sẽ thấy ảnh.

## Kiểm tra tài liệu

- Kiểm link local, ngày, ID, dependency, mapping backlog và trạng thái nhất quán. Checklist chính không được tiếp tục trỏ tới việc đã xong như bước bắt đầu.
- Tách route/field đã có với thiết kế đề xuất. Lệnh test là hướng dẫn, không phải bằng chứng test đã pass.
- Lượt chỉ viết tài liệu không cần build app/chạy corpus; kiểm tra liên kết/cấu trúc và đối chiếu nguồn là phù hợp.
- Báo ngắn bằng ngôn ngữ người dùng: entry point đã tạo/cập nhật, phạm vi đã audit/gom và phần triển khai còn mở; không chép toàn bộ backlog vào câu trả lời.
