# Nghiên cứu xuất DWG

## Trạng thái trong code hiện tại

Cập nhật 01/11/2026: đã có writer scene `cad_native.dwg_writer.write(scene, path)` và container/database `cad_native.dwg_database`, chạy bằng Python stdlib. API nhận `THREEJSVIEW → DWG`, `targetOptions.profile = ac1032-edited-scene-geometry-v1`, `version = AC1032`. FE chốt text đang edit, lấy `editor.snapshot()`, upload và tải artifact `output.dwg`.

QA độc lập dùng Autodesk Core đi kèm DWG TrueView 2027, chỉ bên ngoài luồng sản phẩm. File mới hoàn toàn từ snapshot ECS: 59.343 record, 3.796.236 byte, 18,21 giây; Autodesk OPEN báo `Regenerating model`, exit 0. Lệnh AUDIT không được TrueView hỗ trợ trong phiên này, nên chưa có bằng chứng AUDIT hay full fidelity. Output QA ở `out/dwg-export/ECS.edited.dwg`. Snapshot mẫu lấy các entity thực sự có object/text display trong artifact ECS; chưa phải snapshot thao tác live trên FE.

Writer ghi LINE, POINT, TEXT/MTEXT Unicode, màu/transparency, nền MTEXT, cột MTEXT, đường cong analytic ELLIPSE sau affine transform; các polyline/mesh/hatch/leader/spline được mở rộng thành hình học hiển thị và báo trong fidelity report. Database/layer/font/layout mặc định được dựng mới; không giữ nguyên block graph, XREF, custom data hoặc paper layouts nguồn. Các dạng chưa hỗ trợ phải lỗi rõ; `complete=false`, `autocadComparisonVerified=false`, strict export vẫn chặn. Autodesk không phải dependency hay fallback của converter.

Cập nhật 03/11/2026 (QA bằng `LIST`/`-LAYER ?` của Autodesk Core trong TrueView 2027, so bản gốc ↔ bản export theo handle): writer mã hoá đúng màu/layer của snapshot (0 lệch trên 60.089 entity ECS); entity cấp cao nhất ECS khớp màu, layer, toạ độ, rotation, chiều cao chữ. Đã sửa:

- Layer luôn ghi lineweight mã 29 (AutoCAD hiển thị `-0.010 mm`): nay ghi lineweight và cờ plot của layer nguồn (0.25/0.35/0.5 mm, Defpoints không plot).
- Màu ByLayer bị đổi thành ACI tường minh: nay giữ `BYLAYER` khi màu đã resolve trùng màu layer hiệu lực (cả thành phần block trên layer 0); ByBlock lineweight được resolve khi tách block; layer 0 mặc định là ACI 7 thay vì true-color trắng.
- Export bản vẽ lớn (`cad-large-edit-snapshot-v1`) luôn lỗi ở INSERT đầu tiên: INSERT/DIMENSION/TABLE được ghi bằng các thành phần đã tách; record partial/không hiển thị được bỏ qua và đếm trong report (`DWG_CONTAINER_EXPANDED`, `DWG_ENTITY_OMITTED_NO_DISPLAY`); entity tham chiếu layer không tồn tại ghi vào layer 0.
- MTEXT dài (string stream > 32767 bit) làm hỏng export: hỗ trợ kích thước 2 word.
- LWPOLYLINE/POLYLINE_2D dưới biến đổi đồng dạng được ghi thành LWPOLYLINE gốc (bulge, width, normal khi mirror) thay vì hàng nghìn LINE: ECS 60k → 34k record, 31 s → 14 s; 391/393 polyline khớp từng đỉnh trong AutoCAD.

Còn lại: linetype nét đứt vẫn được tách thành đoạn LINE (chưa ghi bảng LTYPE), hatch tách thành SOLID/LINE, chưa kiểm AUDIT.

Các lỗi tương thích đã sửa qua QA: trang nén cuối cần padding đủ 0x7400; ObjFreeSpace và RevHistory bắt buộc; LAYOUT viewport count là BL trong AC1032; DIMSTYLE_CONTROL có RC đếm handle bổ sung; class DictionaryWithDefault cần metadata version phù hợp và trailer class section 8 byte.

### Ghi chú lịch sử trước khi có scene writer

- Python conversion hỗ trợ cặp `DWG → DWG` bằng cách copy nguyên byte nguồn, kiểm tra lại SHA-256 và magic header trước khi xuất `output.dwg`. Đây là xuất bản gốc an toàn, không phải writer tạo DWG mới.
- Report `native-dwg-source-copy-v1` ghi rõ `viewportEditsIncluded: false`. Scene writer mới dùng profile riêng, không đi qua nhánh này.
- `dwgWrite=true` chỉ cho scene geometry subset AC1032; `dwgSourcePassthrough` báo khả năng xuất đúng nguồn chưa sửa.
- DXF writer hiện tại chỉ là profile hình học ASCII AC1024. Đây không phải lưu DWG gốc: code phân tích/triển khai geometry subset và báo các entity bị bỏ qua; không giữ nguyên block graph, object data, proxy entities hoặc toàn bộ cấu trúc/thuộc tính của bản vẽ nguồn.
- `strict-native` chỉ chấp nhận DWG nguồn xuất lại byte-for-byte; không serialize chỉnh sửa từ viewport.
- Viewer hiện gọi `editor.snapshot()` rồi upload snapshot `THREEJSVIEW`; Python `read_snapshot()` phục hồi scene từ snapshot này. Vì vậy export của viewer phải ghi scene snapshot, không thể dùng profile copy nguồn ở trên.
- `dxf.write()` và `dwg_writer.write()` đều nhận scene. Phạm vi và kết quả QA của writer DWG được ghi ở cập nhật đầu trang.

## Kết luận nghiên cứu

DWG là định dạng cơ sở dữ liệu bản vẽ gốc của AutoCAD, có nhiều đời định dạng. Tài liệu Autodesk hiện nêu AutoCAD 2018 đến 2027 dùng định dạng DWG 2018; bản vẽ mới hơn có thể không mở được bằng ứng dụng cũ hơn. Vì vậy API export cần nhận `targetOptions.version` tường minh và report phiên bản thực tế, thay vì chỉ nhận đuôi `.dwg`.

Phần giới thiệu của tài liệu DWG công khai của Open Design Alliance nêu phạm vi đến 2013; bản PDF dùng trong lần triển khai này có thêm chương 8 về cấu trúc R2018 và các field R2018 trong những chương sau. Tài liệu chỉ là nguồn tham khảo; writer được tự viết, không thêm SDK, thư viện CAD hay executable chuyển đổi vào sản phẩm. Autodesk Core có sẵn chỉ được dùng để QA độc lập ngoài converter.

## Phạm vi nên làm theo từng giai đoạn

### 0. Đã làm: xuất đúng bản DWG nguồn

- Download cùng định dạng trả URL nguồn vì file MinIO đã là DWG.
- API conversion có thể tạo artifact `output.dwg`, nhưng chỉ bằng cách copy nguồn chưa chỉnh sửa và xác minh hash sau khi copy.
- Artifact này không bao gồm thao tác chỉnh sửa/lưu trên viewport. Không dùng nó như “Save DWG” cho model đã chỉnh sửa.
- Không có DXF nào bị đổi tên thành DWG.
- DXF tiếp tục được ghi rõ là hình học subset; report cần liệt kê entity/style/metadata không được xuất.

### 1. Spike writer cho bản vẽ mới, không tái tuần tự hóa DWG gốc

Viết một file DWG mới với database tối giản và whitelist nhỏ, ban đầu có thể gồm `LINE`, `CIRCLE`, `ARC`, `LWPOLYLINE`, `TEXT`, layer cơ bản, model space, header và extent. Giữ nguyên layer/style khi chúng nằm trong whitelist; đối tượng ngoài whitelist phải có mã lý do rõ ràng. Chọn version riêng, bắt đầu bằng một phiên bản mà cấu trúc đã được nghiên cứu đủ; không tuyên bố phiên bản đó bảo toàn proxy/custom object hoặc dữ liệu gốc.

Đầu ra cần kèm `fidelity-report`: version, số entity theo loại trước/sau, layer, handle, bounds, các thuộc tính giữ/mất và các cảnh báo. `strict-native` phải fail nếu có entity hoặc thuộc tính bắt buộc chưa được chứng minh.

### 2. Kiểm chứng độc lập trước khi mở tính năng

- Mở file tạo mới trong AutoCAD hoặc DWG TrueView, chạy `AUDIT`, lưu lại và mở lại.
- So sánh số lượng/type/layer/handle, bounds, hình học cong, text/MTEXT, màu, linetype, block và thuộc tính.
- Thử cả file nhỏ lẫn file đại diện thật; kiểm tra lỗi bị sửa tự động, proxy/mất đối tượng và cảnh báo khi mở.
- Bài kiểm tra bằng reader/writer nội bộ chỉ xác nhận nội bộ; không thay thế kiểm chứng ứng dụng CAD độc lập.

### 3. Mở rộng mới xét bảo toàn bản vẽ đã nhập

Việc này cần serializer cho toàn bộ object graph, owner/reference, handles, class records, tables, blocks, dictionaries, layouts, XREF, annotative context, draw order, extension data, proxy/custom entities, binary sections, checksums và version-specific fields. Chỉ giữ raw byte cho object chưa hiểu không chứng minh được tham chiếu/handle/object map và section khi sửa các object bên cạnh vẫn hợp lệ. Vì thế không được ghi đè file nguồn hoặc quảng bá “round-trip giữ nguyên” khi chưa có kiểm chứng.

## Hợp đồng API/UI cho writer hình học tương lai

- Chỉ nhận DWG version cụ thể (ví dụ `AC1027` hoặc `AC1032`) qua `targetOptions.version`.
- Trả `unsupported`/`422` trước khi chạy nếu mode, version hoặc entity coverage không đáp ứng.
- File và report phải có tên/format đúng; report gồm `writerBuild`, `version`, `entityCoverage`, `propertyCoverage`, `issues`, `complete`, `independentCadVerified`.
- Bật lựa chọn DWG trên UI chỉ sau khi có kết quả QA độc lập đã lưu cho profile/version tương ứng.

## Nguồn tham khảo

- [Autodesk: Drawing file format compatibility](https://help.autodesk.com/view/ACADWEB/ENU/?caas=caas/sfdcarticles/sfdcarticles/AutoCAD-drawing-file-format.html) — các đời AutoCAD và DWG version tương thích.
- [Autodesk: DXF general file structure](https://help.autodesk.com/cloudhelp/2015/ENU/AutoCAD-DXF/files/GUID-D939EA11-0CEC-4636-91A8-756640A031D3.htm) — cấu trúc section/table/object của định dạng trao đổi.
- [Autodesk: Writing a DXF File](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-5D1DFE5C-94FC-43B7-B535-43001D1662C1.htm) — yêu cầu nhất quán khi ghi và thứ tự các bảng/section DXF.
- [Open Design Alliance: Open Design Specification for .dwg files](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf) — tài liệu mở được nêu rõ phạm vi đến DWG 2013; không bao phủ DWG 2018.
