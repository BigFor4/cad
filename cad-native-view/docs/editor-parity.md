# So sánh công cụ CAD và phần Three

Đối chiếu ngày 27/10/2026:

- Nguồn: `p0323-esti-mate-maintenance-frontend/components/OdaEditor.vue` và `static/Three`.
- Đích: `cad/cad-native-view/src` và `public/Three`.

## Kết quả đối chiếu

Hai bản dùng Three `164dev`. Nhiều file vendor khác byte vì CRLF/LF; đây không phải tính năng bị thiếu. Không thay toàn bộ thư mục Three hoặc nâng phiên bản thư viện.

| Công cụ / hành vi trong OdaEditor | Trước thay đổi ở native-view | Kết quả |
| --- | --- | --- |
| Line, Polyline, Arc (10 cách dựng), Circle, Box, Polygon, Ellipse, Spline, Arrow, Leader, Revision cloud, Pencil, Text | Đã có menu Draw | Giữ nguyên |
| Wall, Window, Door, Dimension và các ký hiệu mặt bằng | Đã có submenu Plan symbols | Giữ nguyên |
| Distance, Area | Đã có trong Draw | Giữ nguyên; không thêm mục trùng |
| Trim, Offset, Eraser, Select | Đã có thanh công cụ | Giữ nguyên; thêm thanh chỉnh kích thước Eraser khi dùng |
| Move, Copy, Rotate, Scale, Mirror, Erase; clipboard và isolation | Đã có command/context menu | Giữ nguyên và cập nhật các hành vi Three bên dưới |
| View: Zoom in/out, Previous view, Zoom extents | Có một số lệnh, thiếu tab và Previous view | Thêm tab View và nối đầy đủ các nút |
| Manage: Layers, Properties, Restore isolated, Show all layers | Chức năng rải trong panel/command | Thêm tab Manage |
| Output, Help | Có hộp xuất và command guide; thiếu tab | Thêm tab Output/Help và nút tắt Export vector PDF |
| Group layers | Thiếu cả command và UI | Thêm GROUP/G, context menu, Properties; chọn/biến đổi như một nhóm; Undo/Redo |
| Một nút Explode | Thiếu command và UI | Thêm EXPLODE/X, context menu và Properties; tách nhóm hoặc các dòng MTEXT thành đối tượng riêng |
| Edit text in block | Thiếu UI chọn chuỗi trong instance | Thêm hộp chọn chuỗi từ `cadInstancePath` hoặc nhóm; chọn xong mở Properties cho riêng chuỗi đó |
| Resize bằng click → rê → click | Còn giữ chuột để kéo | Chuyển sang hai lần click, Esc hủy, kể cả lúc chờ chuẩn bị font/native text |
| Ẩn Resize khi có Explode | Chưa có quy tắc chung | Dùng capability chung cho context menu và Properties |
| Highlight sau Mirror | LineMaterial chưa hỗ trợ mặt đảo | Bật DoubleSide/forceSinglePass |
| Move giữ bản gốc và có preview | Preview biến đổi bản gốc | Thêm ghost và đường nối từ base point; commit ở click thứ hai |
| SCALE theo khoảng cách pick và Reference | Chuẩn hóa theo bán kính bbox | Đồng bộ cách tính factor và Reference từ nguồn |
| Select nhiều và zoom | Nhiều overlay/grip DOM và khóa cache lớn | Thêm batching contour, SVG grip dày, cache ma trận và lọc grip trùng theo pixel |
| Snap trong polyline/block | Bỏ điểm giữa polyline, giới hạn số nguồn/điểm hiển thị | Bổ sung vertex và bỏ các giới hạn cắt điểm; vẫn gom điểm hiển thị quá sát nhau |
| Bbox sau resize; nét chữ, khoảng inset/baseline | Thiếu sửa mới từ nguồn | Đồng bộ bounds authoritative, inset, độ chia đường cong và chiều cao text tách dòng |
| Tên font native/TTF/compact | Resolver đơn giản, một số tên bị fallback | Bổ sung alias và variant; parser giữ bold/italic của font native |
| Chữ có nhiều font khi xuất | Snapshot có thể thu glyph thành mesh | Xuất authored/rich text thành MTEXT có inline font/height; giữ semantic text khi tách dòng |
| Properties, Layer list kéo rộng | Đã có PanelResizeHandle | Giữ nguyên |
| Native geometry Properties | Đã có form/capability riêng | Giữ nguyên |

## Cách triển khai theo backend native

Không đưa `odaDwgDatabaseBridge.js` hoặc SDK ODA vào dự án native. Bộ chuyển đổi đã trải INSERT thành các phần tử có ma trận và `instancePath`; không có block ODA nguyên bản để gọi API explode. Hộp chọn chữ dùng đúng instance đã chuyển đổi. Explode MTEXT dùng từng baseline trong layout được cung cấp, giữ vị trí world, font và kích thước từng đoạn thay vì đoán vị trí từ chuỗi ký tự.

Các module bổ sung từ thư mục Three nguồn:

- `DrawingMovePreview.mjs`
- `DrawingSelectionBatch.mjs`
- `DrawingSnapGripOverlay.mjs`
- `commands/GroupDrawingObjectsCommand.js`

Giữ các cải tiến riêng ở native-view: i18n của text editor, chỉnh Properties bảo toàn rich text, font nhúng trong packet, tải tile và chế độ bản vẽ lớn chỉ xem. Không chép đè các phần đó bằng bản Vue.

## Khác biệt còn phụ thuộc converter

- Native converter chưa ghi DWG. Output mở các định dạng thực sự hỗ trợ (DXF, SVG, CADVIEW, PDF); DWG vẫn được đánh dấu chưa hỗ trợ trong hộp xuất.
- Group là nhóm chỉnh sửa trong phiên hiện tại. Snapshot xuất các entity con với ma trận world đúng; converter hiện xuất chúng thành entity riêng, chưa lưu lại cấu trúc GROUP/INSERT để nhập lại thành một nhóm.
- Block gốc đã được converter trải phẳng; không thể giữ nguyên các định nghĩa block động/attribute ODA chỉ bằng thêm nút ở frontend.
- Các định dạng chữ được converter đánh dấu không hỗ trợ và bản vẽ lớn chỉ xem tiếp tục bị chặn sửa/tách. Chất lượng đọc/ghi font, màu inline, decoration và các tính năng MTEXT nâng cao còn theo khả năng converter; đây không phải tính năng tương đương đầy đủ với SDK ODA.
- `DrawingArtifactCache`, `DrawingDispose`, `DrawingSourceTransforms` còn khác vì luồng ODA cloud/local và vòng đời tải cảnh của hai ứng dụng khác nhau. Native-view có loader/dispose/snapshot riêng; không thêm các module chưa được luồng native sử dụng.

## Kiểm chứng

- Unit: ma trận group/ungroup dưới parent transform và Mirror; Undo/Redo; snapshot giữ MTEXT nhiều font; capability và alias font.
- Playwright: ribbon, Group/Explode ở 1440/768/500 px; chọn chữ trong nhóm; nút PDF; baseline/font của từng dòng MTEXT khi xuất; Move ghost/commit/Undo.
- Kiểm tra hồi quy: pan/zoom bằng chuột giữa, visibility/Undo, tọa độ native TEXT, rich text nhiều cỡ, resize hai lần click, kéo panel và Properties native MTEXT.
- Chụp và xem ảnh ở các kích thước trên; các bài UI dùng packet ECS và API fixture, không thay đổi bản vẽ của người dùng.
