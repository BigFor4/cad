# Mốc hoàn tất: bản xem cho 31 file corpus

Ngày 25/10/2026. Hoàn tất phần khắc phục các file không tạo được bản xem trong `E1 - Standard`; không phải chứng nhận đầy đủ mọi entity/đời DWG.

## Kết quả thực tế

31/31 file tạo được artifact THREEJSVIEW qua account API chạy Docker, sau khi sửa đường dẫn ZIP DWF trên Linux. SHA-256 của toàn bộ nguồn trước/sau không đổi. Ba file phụ trợ TXT/CTB không phải bản vẽ được ghi riêng.

| File từng lỗi | Kết quả |
|---|---|
| blocks_and_tables.dwf | DWF6/W2D: 2 trang, 29 layer, 9.456 entity, 9.404 đối tượng vector và 52 text |
| Vinmec combine-init.dwg, 57.914.016 bytes | 900.364 occurrences, 889.709 entity; overview 1.171 batches + 150 tile; API khoảng 355 giây trong lượt corpus |
| visualization_-_aerial.dwg | 6 đối tượng hiển thị cạnh/đường biểu diễn mặt cầu |
| visualization_-_sun_and_sky_demo.dwg | 15 đối tượng wireframe |

[Báo cáo máy đọc đủ 31 file](../validation/2026-10-25-read-all-corpus-api.json) tổng hợp lượt corpus và lần chạy lại cuối. Lỗi Linux ban đầu vẫn được ghi lại, không xóa dấu vết để báo xanh. Kiểm thử được lưu ở `out/corpus-read-all-api.json`, `out/corpus-read-all-final-retests.json`; thông tin đăng nhập/presigned URLs không được ghi vào báo cáo.

## Kiểm tra trình duyệt thật

Dùng skill [test-live-app](C:/Users/ADMIN/.codex/skills/test-live-app/SKILL.md), Chrome kiểm thử riêng tại `http://localhost:5173`, tài khoản QA tự tạo và dữ liệu nguồn thật:

- Vinmec tải root từ MinIO, hiển thị 151 layer; zoom bằng sự kiện chuột thật phát sinh 4 request cấp URL + 4 request MinIO cho 4 tile. Hình học chi tiết và text đã xuất hiện. Không sửa geometry/camera bằng API nội bộ để thay cho kiểm tra tương tác.
- Phát hiện và sửa thêm lỗi gây treo: bộ snap cũ quét tessellation của overview thành hàng triệu candidate. Bỏ qua overview/helper và display-only trong fallback snap. Sau sửa mở/zoom được, không lặp lại tình trạng treo ở vùng đã kiểm.
- DWF hiển thị 2 trang cạnh nhau; đối chiếu tổng thể với hai PNG thumbnail có sẵn trong nguồn, không dùng thumbnail làm geometry. Màu indexed/clip/markup/font traits vẫn là subset.
- Aerial và sun/sky mở được wireframe từ native SAB. Không kiểm chứng đầy đủ BRep, vật liệu hoặc bề mặt với ứng dụng CAD độc lập.

Ảnh: [Vinmec tổng thể](../validation/read-all-vinmec-overview.png), [Vinmec chi tiết](../validation/read-all-vinmec-detail.png), [DWF hai trang](../validation/read-all-dwf.png), [aerial](../validation/read-all-aerial.png), [sun/sky](../validation/read-all-sun-sky.png).

## Kiểm thử

- Python: **65 pass**, gồm MongoDB/MinIO thật, DWF conversion và lifecycle version/rebuild ổn định key.
- Playwright: **4 pass** — nén/giới hạn giải nén, nạp detail/read-only, snapshot text và version/active/rebuild/download/delete.
- FE: **7 client tests + 6 i18n tests pass**, build/typecheck/lint pass.
- Docker build và healthcheck pass; converter và conversion subprocess dùng chung image mới.

## Phần chưa hoàn tất

Tất cả report tiếp tục `complete=false`. Vinmec còn REGION, SPLINE, HATCH và các entity chưa giải mã. 3D mới là edge wireframe, DWF chưa đầy đủ plot semantics. Legacy headers, DWFx, full BRep và DWG writer sau chỉnh sửa chưa triển khai; các gate ở plan 24 vẫn mở.

[Phạm vi và cách chạy lại](../25-read-all-corpus.md). Không chuyển các plan full-fidelity sang finish chỉ vì các file đã có bản xem.
