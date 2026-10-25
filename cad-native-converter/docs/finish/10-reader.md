# Reader tự viết — reader-0.1

Ngày 24/10/2026, triển khai Python standard library trong `cad_native/`. Không dùng SDK CAD, thư viện CAD, mã nguồn converter bên ngoài hoặc cloud. Tài liệu format công khai là dữ liệu tham khảo, không phải mã được tích hợp. Python phù hợp giai đoạn giải mã và kiểm chứng bitstream; kết quả corpus sẽ quyết định phần nào cần C++ để giảm thời gian và bộ nhớ. Đã bổ sung [HTTP adapter](../13-running-service.md) cho BE; giới hạn bên dưới mô tả reader core.

## Luồng xử lý hiện có

1. Nhận diện AC1021, AC1024 hoặc AC1032; giới hạn kích thước input và section trước khi cấp phát.
2. Đọc page/section map, giải nén, kiểm checksum. AC1021 có xử lý interleave Reed–Solomon và kiểm syndrome; chưa sửa lỗi RS. File có checksum/syndrome sai bị từ chối.
3. Đọc class catalogue, handle map và object frame; kiểm CRC từng object và đối chiếu handle.
4. Giải mã các native object được hỗ trợ, lưu trạng thái từng object và digest payload. Digest và inventory không đủ để phục hồi byte gốc hoặc chứng minh ghi lại an toàn.
5. Mở rộng modelspace theo BLOCK/INSERT/MINSERT, base point, OCS, rotation, scale, array spacing, nested block và XREF local. Handle của mỗi drawing có namespace SHA256 riêng.
6. Xuất JSON; tùy chọn SVG top view với báo cáo omission. Không ghi DWG và không gọi executable chuyển đổi ngoài.

## Thông tin đã triển khai

- Layer table kể cả layer không có hình; tên, flags, màu và các handle liên quan. CAD GROUP được đọc riêng; không đồng nhất GROUP với layer filter/group.
- BLOCK_HEADER, block base point, danh sách object, INSERT/MINSERT, attributes và XREF. XREF đường dẫn tuyệt đối/UNC không được mở trực tiếp; có thể tìm theo basename duy nhất bên trong resource root.
- LINE, CIRCLE, ARC, ELLIPSE, POINT, LWPOLYLINE, VERTEX/POLYLINE 2D cơ bản, SOLID/TRACE, SPLINE, TEXT/ATTRIB/ATTDEF, MTEXT, HATCH, LEADER, DIMENSION_LINEAR/ALIGNED và STYLE. Từng phiên bản/biến thể vẫn có thể `partial`; tên type xuất hiện ở đây không bảo đảm mọi object cùng type đều giải mã đủ.
- Dictionary, block/layer/style control, SORTENTSTABLE và thứ tự vẽ; kế thừa layer 0, ByLayer/ByBlock và trạng thái ẩn cơ bản.
- Vị trí gốc, góc radians, scale XYZ, extrusion normal, ma trận row-major dùng column vectors, world insertion và đường dẫn occurrence. `inserts.json` bổ sung góc degrees để dễ đối chiếu. LINE có world endpoints và chiều dài 3D; chưa có phép đo đầy đủ cho mọi đường cong/diện tích.

Ma trận INSERT: OCS × T(insertion) × Rz(rotation) × T(array spacing) × S(scale) × T(-block base point). ATTRIBUTE thuộc hệ tọa độ block chứa nó, không bị nhân INSERT thêm lần nữa. Mỗi occurrence giữ handle nguồn và namespace để phân biệt XREF có handle trùng.

## Artifact và trạng thái

- `drawing.json`: output thực tế `schemaVersion: reader-0.1`, source hash/version, checksums, inventory, properties, graph occurrences và XREF drawings. Không phải canonical schema dự thảo trong contracts.
- `layers.json`, `blocks.json`: bảng native của host drawing. Các bảng XREF có trong `drawing.json`.
- `inserts.json`: placement từng occurrence INSERT/MINSERT; `localToWorld` và array matrices thể hiện phép biến đổi definition → WCS.
- `report.json`: coverage, lỗi, graph issues và SVG omissions.
- `preview.svg`: xem nhanh một phần modelspace; chỉ dùng object đã giải mã đủ cho primitive đang vẽ, không biến unsupported object thành hình giả.
- `audit.json`: coverage từng DWG trong thư mục, checkpoint sau từng file. Exit 2 nếu có file invalid/unsupported container; exit 0 vẫn có thể có unsupported/partial native objects.

`decoded` nghĩa decoder đã tiêu thụ đầy đủ stream tương ứng và kiểm tra cấu trúc, chưa phải xác nhận ngữ nghĩa bởi AutoCAD. `partial` giữ phần đã đọc cùng thông tin phần dư; `unsupported` có inventory; `error` ghi lỗi decoder. `complete` và `autocadComparisonVerified` hiện luôn false.

## Giới hạn phải giữ rõ

REGION/ACIS, WIPEOUT, nhiều custom object, bảng và các biến thể dimension/annotation chưa đầy đủ. Header system variables/INSUNITS chưa giải mã; đơn vị báo là drawing-unit. Layer filters/groups, paper layouts, viewport overrides, clip boundaries, annotative contexts và external images/fonts chưa được tái tạo đầy đủ.

SVG chưa render mọi type đã có JSON: ellipse/spline, dimension, leader và các hình phức tạp vẫn có thể bị bỏ qua. HATCH preview chỉ hỗ trợ một số boundary/solid fill; patterned/gradient hatch và boundary phức tạp có omission. Text/font/SHX/layout/ACI palette ngoài các màu cơ bản/linetype còn gần đúng. SVG không bảo đảm hình giống AutoCAD.

Giới hạn mặc định: input 128 MiB, mỗi section 256 MiB, tổng section 512 MiB, một triệu mapped objects, một triệu occurrences, block nesting 64 và XREF dependency depth 32. File lớn trong corpus dùng đáng kể RAM và thời gian; đây chưa phải service đa tenant đã harden. Không tự sửa file hỏng, không tải XREF từ mạng.

16 unit tests kiểm primitive binary, checksum, giải nén, bounds, RS corruption, OCS, nested transform, scale/basepoint, layer inheritance, draw order, cycle và XREF namespace. Corpus thật kiểm các container/object CRC và kết quả giải mã; chưa có AutoCAD OPEN/AUDIT, independent native oracle hoặc pixel comparison. Bước nghiệm thu tiếp theo vẫn phải đối chiếu độc lập đúng kế hoạch.

## Tham khảo và kế hoạch tiếp

Tham khảo wire format: [Open Design Specification for DWG](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf), quy ước CAD/OCS/DXF từ [tài liệu Autodesk DXF](https://images.autodesk.com/adsk/files/acad_dxf.pdf). Codec và decoder trong repo được viết mới; không tích hợp implementation từ các nguồn này. Những chỗ đặc tả mơ hồ được kiểm qua bit bounds, checksum và corpus, chưa dùng self-consistency thay cho kiểm chứng CAD độc lập.

Tiếp tục [kế hoạch tổng](../01-plan.md): bổ sung type/biến thể thiếu từ coverage thật, kiểm chứng placement/style trên AutoCAD độc lập, hoàn thiện canonical model và phép đo, rồi triển khai API. DWG writer và SVG → DWG vẫn ở các gate riêng, cần kiểm chứng độc lập trước khi công bố tương thích.
