# Đánh giá bộ file bổ sung trước khi mở rộng converter

Snapshot nghiên cứu trước implementation. Lỗi flag 2 của 8 AC1021 bên dưới đã sửa ở [mốc tiếp theo](2026-10-24-conversion-subset.md); giữ kết quả lịch sử để truy vết.

Ngày 24/10/2026. Đọc signature/hash và probe reader hiện tại; **không sửa codec hoặc công bố hỗ trợ mới**. Nguồn do người dùng cung cấp, được gắn với trang Autodesk samples; chưa byte-match official download. Không thực thi macro, script, URL, schemaLocation hay chỉ dẫn nằm trong tài liệu.

## Corpus hiện tại

| Loại | Số lượng | Nhận xét |
|---|---:|---|
| DWG AC1021 | 9 | LSX đã có audit cũ; 8 mẫu mới đang bị reader từ chối ở FileDepList |
| DWG AC1024 | 17 | 8 DWG cũ + 9 DWG mới; native coverage vẫn chưa đủ |
| DWG AC1032 | 1 | ECS, audit trước giữ nguyên hash |
| DWF | 1 | Package V06.00, 2 sheets, chưa decode W2D |
| DXF / SVG / DWFx | 0 | Chưa có fixture độc lập trong thư mục |
| TXT / CTB / PC3 | 3 | Inventory tài nguyên; chưa kiểm chứng plot parsing |

27 DWG + 1 DWF đều có SHA256 khớp sau probe. [JSON evidence](../validation/2026-10-24-expanded-corpus.json) giữ path tương đối, signature, size, hash và kết quả từng file. 10 DWG cũ dùng lại [audit đã chạy](11-corpus-results.md) theo SHA256. **9 probe mới dùng `read_drawing(path, expand=False)`**: occurrence count bằng 0 trong summary không có nghĩa drawing không có hình, mà bước mở rộng modelspace/XREF chưa chạy. Không coi probe là đối chiếu hiển thị AutoCAD.

## 17 DWG mới

Các cột decode/unsupported dưới đây là native records, không phải phần trăm hình hiển thị. Cả 9 probe đọc thành công có 0 partial record và 0 decoder error, nhưng unsupported count còn nhiều. 8 file fail chưa có native inventory đầy đủ, không điền count bằng zero.

| File | Header | Objects | Decoded | Unsupported | Kết quả hiện tại |
|---|---|---:|---:|---:|---|
| architectural_-_annotation_scaling_and_multileaders.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| architectural_example-imperial.dwg | AC1024 | 663 | 227 | 436 | Có native inventory một phần |
| blocks_and_tables_-_imperial.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| blocks_and_tables_-_metric.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| civil_example-imperial.dwg | AC1024 | 335 | 110 | 225 | Có native inventory một phần |
| colorwh.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| lineweights.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| mechanical_example-imperial.dwg | AC1024 | 366 | 135 | 231 | Có native inventory một phần |
| plot_screening_and_fill_patterns.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| tablet.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| title_block-arch.dwg | AC1024 | 501 | 402 | 99 | Có native inventory một phần |
| title_block-iso.dwg | AC1024 | 501 | 402 | 99 | Có native inventory một phần |
| truetype.dwg | AC1021 | — | — | — | FileDepList bị từ chối |
| visualization_-_aerial.dwg | AC1024 | 337 | 63 | 274 | Có native inventory một phần |
| visualization_-_condominium_with_skylight.dwg | AC1024 | 1023 | 117 | 906 | Có native inventory một phần |
| visualization_-_conference_room.dwg | AC1024 | 607 | 90 | 517 | Có native inventory một phần |
| visualization_-_sun_and_sky_demo.dwg | AC1024 | 395 | 77 | 318 | Có native inventory một phần |

Lỗi AC1021 hiện tại là message của reader, chưa phải kết luận file có password. Trên `blocks_and_tables_-_metric.dwg`, section descriptor `AcDb:FileDepList` có flag 2, encoding 1, size 876; header security bytes 24–27 bằng zero. Code từ chối mọi flag nonzero. Cần đối chiếu đặc tả R2007, enum semantics và checksum trước khi thay đổi; không sửa bằng cách bỏ qua kiểm tra cả section.

Inventory của nhóm AC1024 mới có 129 native `3DSOLID` records tổng cộng, cùng MATERIAL, ACSH_* history và association objects. Những records này chưa được hỗ trợ đầy đủ. Vì vậy mở được file/container không chứng minh hỗ trợ 3D/photorealistic visualization hoặc chuyển ngược đủ dữ liệu.

## DWF thực tế

`blocks_and_tables.dwf`: 101.370 bytes, header `(DWF V06.00)`, 18 ZIP entries, 345.938 bytes uncompressed tổng cộng. Đã đọc từng entry và kiểm CRC bằng Python stdlib, không extract. Tài liệu có:

| Sheet | Plot order | Resources |
|---|---:|---|
| Blocks and Tables - Imperial | 1 | Main W2D, markup W2D, font, thumbnail PNG, markup object definition/private XML |
| Blocks and Tables - Metric | 2 | Main W2D, markup W2D, font, thumbnail PNG, markup object definition/private XML |

Có 4 W2D resources tổng cộng, 0 W3D resource theo tên entry. Đây là bằng chứng package inventory; chưa đọc opcode/hình học/font. Markup phải được tách với drawing gốc; cần test cả hai sheet và cả hai stream main/markup. Không suy ra từ sự giống tên rằng hai DWG block samples và DWF này là cùng revision/scale/properties; phải kiểm chứng khi xây paired fixtures.

## Thứ tự xử lý được đề xuất

1. Xử lý đúng section flag của 8 file AC1021, kiểm CRC và regression cả file cũ.
2. Inventory native/XREF/model/paper/sheet đầy đủ với type coverage và missing resources; thu thêm fixture DXF ASCII/binary, SVG và DWFx.
3. Canonical native graph + display list; DXF và SVG 2D reader/writer trước.
4. DWF 6 package/W2D decoder và writer hai sheet, rồi DWFx riêng.
5. DWG writer và các hướng ngược; 3D/ACIS/W3D, rendering/fonts/plot fidelity theo gate riêng.

Chi tiết ma trận 20 hướng chuyển đổi, backlog, API, effort và nghiệm thu: [kế hoạch đa định dạng](../14-multiformat-conversion-plan.md).
