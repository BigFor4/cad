# Rà soát và triển khai bổ sung — 2026-10-27

Ngày theo client: 2026-10-27, Asia/Bangkok. Workspace có folder `2026-10-27-2113`; README bản nháp vẫn ghi đường dẫn `2026-10-26-2113`. Giữ lịch sử thời điểm bản nháp, dùng folder thực tế làm entry point.

Đây là lượt thực thi T01–T09. Không đổi các test/bằng chứng cũ thành kết quả chạy mới. Working tree có nhiều thay đổi đang stage; giữ nguyên index và các file đã xóa/chuyển của người dùng.

## Bổ sung còn thiếu trong plan

1. Kiểm chứng building blocks hiện tại trước khi làm lại: Resize capability, authored-property pipeline, panel handles và displayText đã có một phần. Baseline TypeScript đang lỗi extra brace ở `threeEditor.ts`; cần sửa trước khi test UI.
2. Checkpoint phải có payload bền vững trên MinIO. Mongo chỉ giữ pointer/hash, phase/batch và tiến độ nhỏ; thư mục `/tmp` không thể là checkpoint qua restart container.
3. Compile batch cần lưu cả cursor occurrence, offset/parts overview và spool từng tile. Resume phải truncate tail chưa commit và không compile lại batch đã xong; chỉ lưu tile cuối không đủ gate compile resume.
4. Dùng chunks immutable + manifest để không upload lại toàn bộ spool ngày càng lớn mỗi batch. Manifest được công bố sau các chunk; pointer DB ghi với điều kiện lease/attempt/generation. Không dùng Mongo transaction trên standalone.
5. Bind checkpoint với SHA source, request signature, generation và fingerprint code/resources. Checkpoint sai hash hoặc stale phải từ chối, không publish artifact dở.
6. Sweep phục hồi chạy startup và mỗi 300 giây trong worker/API đã có. Lease nhanh vẫn giữ; không requeue job có lease hợp lệ chỉ vì file lớn chậm. API đã tắt hoàn toàn không thể chạy cron nội bộ: restart service kích hoạt startup sweep; Compose restart policy lo process sống lại.
7. Progress event mang dữ liệu nhỏ trực tiếp đến FE. Không GET job/list cho từng progress tick; snapshot lúc ready/reconnect/terminal. Notification trong app, dedupe theo owner/job/generation; không xin quyền desktop notification.
8. Text alignment/attachment chỉ sửa paragraph/frame. Không truyền lại toàn bộ defaults như một style patch; giữ từng run và line spacing riêng nếu không sửa chúng. Properties async cần chống response cũ ghi vào selection mới.
9. Resize bbox có capability kiểm tra đúng một text editable, không suy từ tên layer. ATTRIB/dimension/read-only tile có reason hoặc bị chặn; không âm thầm đổi TEXT thành MTEXT.
10. T07 phải giữ raw canonical, thêm displayText + format/issues. Không dùng regex xóa control code rồi ghi đè raw. Unsupported editing phải báo rõ; text trộn run cần bảo toàn style ở phần không sửa.
11. T05 gate gồm live-render, bounds/picking/highlight/snapshot/undo; T06 pointer capture/release/unmount, hai panel cùng mở, viewport tối thiểu và keyboard/mobile.

## Thực hiện

Bắt đầu từ T07/T03/T04 → T02/T05/T01/T06/T09; T08 bổ sung checkpoint lớn và contract progress. Report chỉ đánh done sau test và scope thực tế.
