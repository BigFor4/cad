# Thứ tự thực hiện và kiểm chứng ngày 27/10

> Cập nhật sau thực thi: xem [README trạng thái](README.md) và [báo cáo + bằng chứng](finish/implementation.md). Phần bên dưới giữ audit/thiết kế/gate ban đầu; không phải mọi mục đã được đóng.


## Bắt đầu

1. Đọc [README](README.md), [audit](01-audit.md), `AGENTS.md` hiện hành; kiểm tra Git status và process/port để không đè hoặc tắt môi trường của người dùng.
2. Kiểm tra FE `http://localhost:5173`, converter health và Mongo/MinIO; xem README gốc để chạy đúng mode Docker/account. Không tạo Node API mới. Không build/restart worker khi đang có conversion cần giữ mà chưa xem trạng thái.
3. D00: đăng nhập bằng quyền được cấp, mở đúng link ECS, active/explicit version và PDF/SVG liên quan; lấy snapshot dữ liệu/ảnh trước sửa. Credentials chỉ trong bộ nhớ phiên, không lưu trace login.
4. Ghi trạng thái khởi đầu các task đang làm, người/agent phụ trách và dependency. Không đồng thời sửa cùng module trong hai task mà chưa thống nhất interface.

## Các đợt nên làm

| Đợt | Task | Đầu ra có thể review trước khi chuyển tiếp |
|---|---|---|
| A | D00 → D05 | Fixture pan/zoom và ảnh/camera trước-sau; middle không còn fit ngầm |
| B | D01 | Contract/auth/revision + BE emit + FE connection + proxy; test hai user/rebuild/reconnect; Network hết poll 500 ms |
| C | D02 → D03, D06 | Truy nội dung PDF bị bỏ, nền/theme đúng, ký hiệu X/callout đúng nguồn và ảnh tham chiếu |
| D | D08 → D07 | Semantic property/identity chuẩn rồi thêm thao tác node con; không phá visibility cha/con hoặc instances |
| E | D04 ↔ D09 | Stroke model và curve model thống nhất, export từng đích + independent QA; cùng source tolerance/units |
| F | B01–B13 theo dependency và ưu tiên người dùng | Đóng từng subset với evidence; chưa hứa xong các codec/writer lớn trong ngày |

D02/D06 có thể bắt đầu điều tra ngay sau D00; không cần chờ socket để đọc geometry. D04 và D09 cần thống nhất stroke/curve contract trước khi triển khai hai renderer/writer khác nhau. D08 phải phân biệt semantic color/anchor trước khi sửa UI để tránh chỉ làm bảng trông giống hình.

## Ma trận kiểm tra tối thiểu

| Nhóm | Dữ liệu/kiểm tra |
|---|---|
| Source/version | SHA trước/sau; active mặc định và `?version`; rebuild cùng job/key/settings; report build/generation đúng |
| Socket | Hai user; multi-tab; fast completion; failed job; disconnect/restart/reconnect; duplicate/stale event; logout; không có HTTP poll dày |
| PDF/SVG/theme | Cùng sheet/units/visibility; OCG và nội dung; paper backdrop vs fill thật; nền tối/sáng; clipping/text/masks |
| Pan/zoom | Input chuột thật; giữ giữa, drag/release ngoài canvas, double middle, wheel; đo object scale/camera chứ không chỉ screenshot |
| Ký hiệu X | Triangle/X/leader/callout A/1 và circuit IDs cùng ROI với ảnh 4; source handles/font/layer/INSERT; selection/toggle/export |
| Layer tree | Leaf và parent eye/fit; mixed/hidden ancestor; duplicate block instance; pagination/search; tiled unload/reload |
| Properties | BYLAYER/BYBLOCK/explicit; texture color vs material tint; multi-select; WCS anchor/units/rotation/nested transform; edit/undo/export |
| Stroke/curve | Lineweight và variable width; arc/ellipse/spline/bulge/Bézier; closure/tangent/chord error/caps/joins/dash; independent SVG/PDF/CAD viewer |
| Corpus/performance | 31-file display regression khi thay reader/shared geometry; ROI comparisons cho fidelity; Vinmec RAM/GPU/tile cap và không dựng snap từ overview |

Chạy test hẹp sau mỗi nguyên nhân đã sửa; chạy build/lint/unit/integration phù hợp sau các thay đổi tương ứng. Không chạy lại corpus mất nhiều phút cho mỗi thay đổi tài liệu/label; thay shared reader/geometry cần corpus và feature checks thích hợp. Không thêm test chỉ lặp lại implementation hoặc nâng threshold để che lỗi.

Tham khảo lệnh hiện có:

```powershell
# converter repo; integration chỉ dùng DB/bucket test riêng
python -m unittest discover -s tests
python tools/test_corpus_account_api.py --targets THREEJSVIEW --cleanup --output out/corpus-2026-10-27.json

# frontend repo
npm run build
npm run lint
npx vitest run src/lib/cadNativeClient.test.ts src/i18n
npx playwright test
```

Các test socket/interaction/fidelity mới cần bổ sung theo task, không coi lệnh test cũ là coverage sẵn có cho chúng. Khi kiểm trực tiếp link/selection, dùng skill `test-live-app` theo hướng dẫn hiện hành; ảnh fixture không thay cho file thật.

## Bằng chứng và điều kiện đóng task

Mỗi report phải có: ID task, source/version/hash/layout/ROI, build/profile/revision, nguyên nhân đã xác minh, file/code đã sửa, tests đã chạy và kết quả, ảnh trước/sau, hạn chế còn lại. Report auth/socket chỉ lưu trạng thái/path đã làm sạch; không lưu cookie/token/presigned URL.

Chỉ đánh done khi đã có code và kiểm chứng đúng hành vi người dùng. `investigating` hoặc `partial` nếu mới tìm nguyên nhân/chạy fixture, đang thiếu độc lập xác minh hoặc chưa đối chiếu file thật. Nếu omission chưa thể sửa trong đợt, giữ task mở và ghi phạm vi fallback/unsupported công khai.

## Bàn giao cuối ngày

- Cập nhật trạng thái D00–D09/B01–B13, ghi task con nào xong, task nào tiếp tục; không chuyển status cả nhóm thành done khi chỉ sửa một case.
- Tạo `finish/<task>-<mô-tả>.md` và `evidence/<task>/` khi có kết quả; thêm link vào README ngày này và mục lục docs. Thư mục evidence/finish chỉ tạo khi có nội dung thực.
- Ghi đúng bước tiếp theo, dữ liệu tái hiện, process/port còn chạy, job đang chạy và vấn đề chưa giải quyết. Không xóa nguồn hoặc kill toàn bộ Chrome/node; chỉ đóng helper QA tự tạo.
- Nếu chuyển việc sang ngày mới, tạo folder ngày mới với carry-over ID/link và đổi entry point; giữ report ngày cũ để truy vết. Không để agent sau bắt đầu từ câu “4 file chưa đọc được” đã lỗi thời.
