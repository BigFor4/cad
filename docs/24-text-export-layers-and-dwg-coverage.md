# Plan 24 — text, cây layer, export và phạm vi DWG

Ngày 25/10/2026. Tiếp nối plan 22/23; không coi mọi job thành công là đủ fidelity.

## Các lỗi có bằng chứng và bản sửa

- TEXT e2/e46C3/e5AA7 trong ECS: `horizontalAlign=1`, `verticalAlign=2`, height 250; baseline trước đây không trừ 125 nên chữ lệch tâm khung. Đã xử lý canh giữa/top theo chiều dọc.
- MTEXT security dùng `lineSpacingFactor=.888`; nhánh At least trước đây ép về 1.0. Đã áp factor cho cả nhánh này (250 × 5/3 × .888 = 370).
- Text hiển thị bằng texture trên plane: chọn plane từng ra hình chữ nhật. Highlight nay lấy đường biên alpha của glyph, gồm lỗ chữ; không lấy cạnh plane. Đây là outline raster ở độ phân giải hiển thị, chưa phải native SHX/TrueType curves.
- Snapshot giữ alignmentPoint gốc dù text frame đã có insertion/rotation trong matrix: khi xuất lại vị trí bị áp hai lần. Editor còn rebase geometry về tâm; snapshot nay bù phép dời mesh. Không xóa chữ/đối tượng xa để che lỗi.
- PDF numeric serializer trước dùng số dạng exponent cho residue rotation, không hợp lệ theo PDF; đã chuyển sang decimal cố định, QA render/extract được SMALL REV và STANDARD LAYERS.
- PDF dùng trang A2 cố định gây dư giấy: trang mới bám tỉ lệ nội dung hiển thị với lề 20 pt. SVG tiếp tục dùng bounds thật của các primitive/text đã sửa; không cắt loại bỏ entity nguồn.
- Tree: layer theo native layer ID, không gom theo màu; mở từng layer xem entity; chỉ lồng INSERT theo instancePath nguồn. Chưa giải mã layer-filter hoặc CAD GROUP để tự suy luận các quan hệ đó. Pagination 100 node tránh dựng toàn bộ DOM.
- Document bar và editor options chuyển vào header cạnh logo, giải phóng hai hàng viewport.
- API docs dùng 9 locale giống FE; cập nhật phạm vi 5 readers/4 writers và hướng dẫn session cookie.

## Font nguồn

Phát hiện chính trên ECS: Liberation Sans trong Docker cho e639B rộng 10900.64; Arial trên host 10476.81, native DWG extentsWidth 10439.29. Không đổi width theo tên file. `CAD_FONT_DIR` ưu tiên thư mục font tài nguyên; Compose mount `.local/fonts` readonly và máy này đã chuẩn bị 4 Arial faces. Không đưa font OS vào repo/image. CADVIEW nhúng từng face dùng cho layout trong giới hạn 16 MiB, theo embedding flags; FE kiểm SHA-256, tạo FontFace tương ứng hash và dùng đúng face cho canvas. SVG/PDF cũng dùng face đó. Không có font gốc thì report phải ghi substitution. SHX và shaping nâng cao vẫn mở.

## Nghiên cứu phiên bản AutoCAD/DWG

Theo [Autodesk 2027 — DWG file changes](https://help.autodesk.com/cloudhelp/2027/ENU/AutoCAD-Customization/files/GUID-D029509F-A2A0-4A7E-BDD5-FE95E7235C5C.htm), AutoCAD 2018–2027 cùng thế hệ DWG 2018. Không viết decoder riêng theo từng năm AutoCAD. [Mã DWG chính thức](https://www.autodesk.com/support/technical/article/caas/sfdcarticles/sfdcarticles/drawing-version-codes-for-autocad.html) và [ma trận tương thích](https://www.autodesk.com/support/technical/article/caas/sfdcarticles/sfdcarticles/AutoCAD-drawing-file-format.html) là nguồn tham khảo, không phải implementation.

| Header | Đời AutoCAD | Runtime hiện tại |
|---|---|---|
| AC1002/03/04/06/09 | 2.5, 2.6, R9, R10, R11/R12 | Nhận diện; chưa decoder |
| AC1012/14/15 | R13, R14, 2000–2002 | Nhận diện; chưa decoder |
| AC1018 | 2004–2006 | Nhận diện; chưa decoder |
| AC1021 | 2007–2009 | Reader subset |
| AC1024 | 2010–2012 | Reader subset |
| AC1027 | 2013–2017 | Nhận diện; chưa decoder |
| AC1032 | 2018–2027 | Reader subset |

Cùng header không đảm bảo đủ entity: ACIS/3DSOLID, AEC/Civil/custom proxies, layout, xref và font cần codec/tài nguyên riêng. Không nâng READABLE bằng cách đổi whitelist/header. Thứ tự mở rộng: AC1027 → AC1018 → AC1015 → R13/R14 → legacy, có corpus thật và độc lập kiểm mỗi nhánh như [plan 12](12-version-roadmap.md).

## DWG export — ưu tiên còn mở

Tải DWG gốc qua Downloads đã có, giữ nguyên bytes. **Xuất DWG sau chỉnh sửa chưa có writer**; API tiếp tục 422 cho target DWG. Không đổi đuôi DXF thành DWG hay trả nguồn cũ thay bản chỉnh sửa.

Gate để phát hành writer giới hạn: chọn một phiên bản đích; encode container/pages/CRC và object/handle tables; LINE/ARC/CIRCLE/LWPOLYLINE + layer/style/block/text thuộc profile; báo lỗi entity/metadata không bảo toàn; mở bằng AutoCAD độc lập và kiểm hình học/properties, rồi mới bật capability. Giữ nguồn immutable. Các trường chưa hiểu không được sao chép mù vào file mới. Chưa đủ gate để đưa vào finish.

## Nguồn đặc tả text

- [Autodesk TEXT](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-62E5383D-8A14-47B4-BFC4-35824CAE8363.htm): group 72/73 và alignmentPoint.
- [Autodesk MTEXT](https://help.autodesk.com/cloudhelp/2020/ENU/AutoCAD-DXF/files/GUID-5E5DB93B-F8D3-4433-ADF7-E92E250D2BAB.htm): attachment 1–9 và spacing factor 3-on-5.

## Gate còn lại

- [ ] Đủ TEXT Aligned/Fit/Middle/Bottom, oblique/mirroring, SHX/stacking/columns/paragraph features; không tuyên bố toàn bộ font fidelity.
- [ ] Kiểm đối chiếu độc lập vùng security và SMALL REV trên đúng cùng view/zoom; ảnh khác zoom không dùng đo tuyệt đối.
- [ ] Native CAD GROUP/layer filters và visibility overrides đầy đủ.
- [ ] Các decoder legacy, DWG writer và 3D đầy đủ vẫn mở. Bốn file từng không convert được đã có [bản xem subset](finish/2026-10-25-corpus-display-readers.md); chưa chứng minh toàn bộ entity/fidelity.

[Kiểm chứng cuối và ảnh](validation/2026-10-25-text-export-layer-checks.md). MTEXT background mask và native MULTILEADER vẫn là gate mở; không đánh dấu cả plan hoàn tất.
