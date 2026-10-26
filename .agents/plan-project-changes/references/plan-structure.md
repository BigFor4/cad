# Khung kế hoạch và task mẫu

Đọc khi tạo plan nhiều đầu việc hoặc gom việc theo ngày. Điều chỉnh theo scope, không bắt buộc số file/heading cố định.

## Chọn cấu trúc

- Một lỗi rõ: một file với hiện trạng, thay đổi, acceptance và verification thường đủ.
- Nhiều lỗi/cross-stack hoặc bàn giao: entry point + audit + yêu cầu mới + backlog tổng hợp + execution/handoff. Tách design riêng khi contract đáng kể.
- Với `docs/YYYY-MM-DD/`, README là mục lục và thứ tự xử lý, không lặp mọi task. Tạo `finish/` và `evidence/` khi có nội dung thật theo convention.
- Ví dụ trong repo: `cad-native-converter/docs/2026-10-27/`. Đây là ví dụ cấu trúc, không phải ngày mặc định hay trạng thái vĩnh viễn.

## Audit có nguồn

| Hạng mục | Bằng chứng/thời điểm | Scope đã đạt | Phần mở hoặc khác ảnh mới | Task |
|---|---|---|---|---|
| Dữ liệu thật | Code, report/test/ảnh | Giới hạn cụ thể | Gap hoặc giả thuyết | ID ổn định |

Giữ các kết luận lịch sử đã được supersede. Ví dụ corpus trước không tạo được artifact, mốc sau đã tạo được: mục tiêu hiện hành chuyển sang fidelity còn thiếu, không làm lại toàn bộ việc tạo artifact.

## Task triển khai

```markdown
## <ID> — <Hành vi cần thay đổi>

Trạng thái / ưu tiên:
Yêu cầu và case tái hiện:
Hiện trạng có bằng chứng:
Chưa xác minh:
Module/contract liên quan:

Các bước dự kiến:
- Thu bằng chứng còn thiếu hoặc sửa nguyên nhân đã xác nhận.
- Giữ invariants; cập nhật dependency/contract nếu cần.
- Kiểm hành vi mới và case cần bảo toàn.

Acceptance / evidence:
- Hành vi hoặc số đo phải đạt, trên dữ liệu nào.
- Test/live/independent check chứng minh gate đó.

Dependency / giới hạn / bước tiếp theo:
```

Không để các ô trống nguyên trạng trong plan bàn giao. Nếu chưa có đáp án, ghi phần cần điều tra và dữ liệu cần thu; không bịa nguyên nhân hoặc kết quả.

## Contract khi cần

Nêu field/route **đề xuất**, producer/consumer, source of truth, ownership và ordering/versioning; test các race liên quan. Ví dụ job rebuild dùng lại ID cần xử lý stale terminal event và cache lần trước. Không bắt mọi dự án thêm generation/revision nếu lifecycle của nó khác.

## Backlog tổng hợp

| ID hiện hành | Mục tiêu mở | Partial đã có | Gate đóng | ID/plan nguồn |
|---|---|---|---|---|
| Một nơi theo dõi | Tránh trùng yêu cầu mới | Không làm lại | Theo scope thực | Traceability |

Mọi task cũ còn mở cần nơi theo dõi hoặc lý do loại khỏi scope; không chỉ ghi đã đọc plan. Gộp theo mục tiêu/module khi có ích, giữ các gate phụ.

## Execution và carry-over

Sắp dependency → đợt triển khai → validation → bàn giao. Lệnh test phải đúng repo/mode; chỉ rõ test mới cần bổ sung, không trình bày coverage tương lai như đã có.

Report sau triển khai có task ID, case/version/build, nguyên nhân, thay đổi, test/evidence, giới hạn và bước tiếp theo. Chuyển sang ngày khác giữ ID hoặc mapping và đổi entry point, không đổi ngày bằng chứng cũ.
