# Kế hoạch bổ sung — text layer, Properties và convert file lớn

Thời điểm lập plan: **2026-10-26 21:13 (giờ địa phương)**. Folder hiện tại `docs/2026-10-27-2113/` được tạo theo yêu cầu “folder theo ngày giờ”; đây là plan bổ sung, **không thay thế** kế hoạch ngày [2026-10-27](../2026-10-27/README.md) và không đổi ngày các bằng chứng lịch sử 24–25/10.

Bản nháp ban đầu chỉ lập plan. **Đang thực thi và kiểm chứng trong lượt 27/10**; xem [review bổ sung](04-review-and-implementation.md). Trạng thái bảng dưới là baseline bản nháp, chưa phải kết quả triển khai.

## Phạm vi 9 yêu cầu

| ID | Yêu cầu | Trạng thái | Ưu tiên | Gate chính |
|---|---|---|---|---|
| T01 | Thêm mục **Resize** vào menu chuột phải; chỉ text mới được resize bbox | `todo` | P0 | Text đơn lẻ mở được frame/grip; line/circle/polyline không có mục này; resize không đổi font size trái ý |
| T02 | Text vẽ mới trong viewport có đủ thuộc tính như text mặc định/import (justify, line spacing, width…) | `partial` | P0 | Cùng một schema Properties cho authored text, TEXT/MTEXT import; field hỗ trợ sửa được, field không hỗ trợ có lý do |
| T03 | Chọn text không tô màu cam toàn layer/chữ; chỉ highlight viền ngoài | `investigating` | P0 | Màu chữ nguồn giữ nguyên; chỉ có outline; export không dính highlight |
| T04 | Đổi justify giữ nguyên font/size/style riêng của từng run, chỉ đổi vị trí | `investigating` | P0 | Run có size/font khác nhau vẫn giữ nguyên sau khi đổi justify; undo/export đúng |
| T05 | Sửa Properties phải cập nhật ngay view chứa | `partial` | P0 | Mọi field sửa được đều cập nhật canonical + renderer + snapshot/undo, không cần chọn lại/reload |
| T06 | Properties panel và Layers panel kéo rộng được | `todo` | P1 | Kéo độc lập, có min/max, nhớ kích thước, bàn phím và mobile dùng được |
| T07 | Không hiện chuỗi MTEXT thô trong Properties; converter trả text hiển thị để sửa | `todo` | P0 | `SMALL REV TRIANGLE FOR PAPERSPACE` hiện sạch; sửa được; raw vẫn là nguồn canonical |
| T08 | Convert file lớn: lưu bước/checkpoint vào DB, chạy theo batch, FE loading, socket báo xong, cron 5 phút chạy tiếp | `todo` | P0 | Restart giữa convert vẫn tiếp tục từ checkpoint; không mất/không nhân đôi artifact; progress + notification đúng |
| T09 | Dịch đầy đủ mọi chuỗi mới | `todo` | P0 | Đủ 9 locale (vi, en, fr, de, hi, en-AU, ko, ja, zh), test parity pass, không hard-code tiếng Anh |

`partial` nghĩa là đã có building block trong code nhưng chưa nối đủ UI/runtime; `investigating` nghĩa là đã xác định được nhánh code khả nghi nhưng chưa tái hiện trên file thật của người dùng. Không dùng các nhãn này như “đã sửa”.

## Đọc theo thứ tự

1. [Audit code và phần chưa xác minh](01-audit.md).
2. [Plan text layer, Properties và i18n](02-text-and-ui-plan.md) — T01–T07, T09.
3. [Thiết kế convert file lớn có checkpoint, progress và cron](03-large-file-resumable-conversion.md) — T08.

## Quyết định và giả định đã chốt cho plan

- **“Modal Properties”** trong code hiện tại là panel `<aside class="inspector-panel">`, không phải `Modal` dùng cho file/export/report. T06 kéo rộng **Properties panel** và **Layers panel**. Nếu người dùng thực sự muốn một modal Properties riêng, cần đổi phạm vi T06 trước khi làm.
- **Resize chỉ dành cho text**: một text entity đang chọn, không áp dụng cho layer, block, dimension/leader label, attribute hoặc nhiều đối tượng. BBox resize thay đổi khung/wrap, không tự scale glyph theo font size.
- **“Justify”** được hiểu là alignment/attachment của text (9 tổ hợp cho MTEXT; horizontal/vertical align cho TEXT), không chỉ CSS `text-align`. Giữ style từng run là invariant bắt buộc.
- **Raw MTEXT vẫn là nguồn canonical**; text hiển thị là trường dẫn xuất. Không ghi ngược chuỗi đã format vào property hiển thị, không để mất control code khi chưa có parser/serializer tương ứng.
- **T08 ưu tiên account/CloudStore**: Mongo giữ record nhỏ/pointer/progress; MinIO giữ checkpoint payload và artifact lớn. Không đưa geometry/checkpoint lớn vào Mongo.
- **Cron 5 phút chạy trong process API/worker hiện có**, không thêm Node service hay scheduler mới. Đây là sweep phục hồi; lease/reclaim nhanh hiện có vẫn giữ vai trò phát hiện job chết sớm.
- **Không thêm CAD SDK, converter ngoài hay cloud conversion**. Các thay đổi nằm trong reader/converter Python, bridge/Three runtime và React hiện có.

## Thứ tự thực hiện đề xuất

| Đợt | Task | Lý do |
|---|---|---|
| 0 | Chuẩn bị fixture | Cần file/version/handle/ROI thật cho text có nhiều run và file lớn; ảnh trong chat chưa phải fixture độc lập |
| A | T07 → T03 → T04 | Sửa hiển thị/sai style độc lập, ít rủi ro, tạo nền cho T02/T05 |
| B | T02 → T05 → T01 | Cùng contract Properties/apply; T01 dùng lại text capability và frame đã có |
| C | T06 + T09 | Hoàn thiện UX và phủ đủ 9 locale sau khi chốt chuỗi |
| D | T08 | Backend lớn, có checkpoint/lease/restart; nên làm thành nhánh riêng, không trộn với sửa UI text |

T07 và T03 có thể bắt đầu ngay sau fixture. T04 phải làm trước T02/T05 để tránh xây UI trên hành vi làm mất style. T08 không phụ thuộc T01–T07, nhưng không nên chạy song song với thay đổi job contract nếu chưa thống nhất field `progress`.

## Định nghĩa hoàn tất cho từng task

Một task chỉ đóng khi có đủ:

- Code đúng source of truth và contract đã ghi trong plan.
- Test hẹp tái hiện case người dùng, không chỉ test implementation.
- Kiểm tra 9 locale cho mọi label/message/option mới.
- Ảnh/JSON/log evidence đúng scope, không chứa cookie/token/presigned URL.
- Ghi rõ phần chưa hỗ trợ; không mở capability hoặc đổi nhãn khi codec/renderer chưa đáp ứng.
- Báo cáo trong `finish/` của folder ngày khi thực thi; plan này không tự chuyển thành “done”.

## Kiểm chứng dự kiến

```powershell
# frontend
npm run typecheck
npm run lint
npm test
npx playwright test tests/<focused-text-spec>.spec.ts

# converter
python -m unittest discover -s tests
```

Chỉ chạy corpus lớn khi thay shared reader/geometry hoặc khi T08 cần đo. Lượt lập plan này **không chạy** các lệnh trên; kết quả test cũ trong docs không phải test vừa chạy.

## Liên hệ backlog hiện hành

T01–T07 chủ yếu thuộc B01 (text/font/layer semantics), B03 (semantic edits), B04 (selection/snap), B13 (docs/locale) và D08 (Properties). T08 thuộc B09/B11 (large-file, worker/operational gaps). Khi bắt đầu thực thi, cập nhật [backlog 27/10](../2026-10-27/04-consolidated-backlog.md) và [IMPLEMENTATION_STATUS](../IMPLEMENTATION_STATUS.md) bằng ID T01–T09, không tạo implementation thứ hai dưới ID B.
