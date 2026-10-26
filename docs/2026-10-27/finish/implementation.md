# Thực thi plan 2026-10-27

Ngày thực thi thực tế: **2026-10-26** (Asia/Bangkok), theo yêu cầu triển khai folder kế hoạch 27/10. Working tree sạch trước đợt sửa; không commit/stage. Đây là báo cáo subset, không chứng nhận toàn bộ B01–B13.

## Thay đổi

- D01: Python stdlib RFC 6455, cookie + Origin + owner room; không nhận userId từ client. Thông báo sau khi ghi DB, `generation` và `revision` cho rebuild cùng job ID. Heartbeat, giới hạn kết nối và hàng đợi, đóng khi thu hồi session. FE chia sẻ socket mỗi tab, reconnect/backoff và HTTP snapshot khi ready; bỏ interval poll job và library/version. Tự mở lại bản rebuild khi viewer không có sửa chưa xuất. Vite proxy bật WS; OpenAPI/capabilities và docs UI 9 locale mô tả giao thức.
- D05: bỏ fit ngầm trong middle auxclick/double-click. Giữ pan bằng nút giữa, zoom bằng wheel.
- D02/D03: mẫu PDF có nền trắng toàn MediaBox và thứ tự stroke/fill bị phá bởi batch toàn cục. Chỉ ẩn nền giấy đầu trang, batch liên tiếp theo thứ tự paint và style/layer; đọc w/J/j. Mẫu ECS PDF tăng từ 242 lên 2.020 render object, vẫn 74 OCG layer. Dark display nâng riêng mực đen, không đổi màu nguồn dùng Properties/export. SVG chỉ ẩn rect giấy đầu root khớp viewBox, giữ fill trắng thực.
- D06: đọc DICTIONARYVAR CANNOSCALE, SCALE và block annotation context version 4; chọn context đang active theo tên scale nguồn, không theo hình hay tên file. Áp dụng INSERT scale và delta cho attributes; kế thừa layer 0 của ATTRIB; sửa TEXT/ATTRIB Middle anchor.
- D07: node con/nhóm INSERT có eye + fit riêng, stable key theo layer/instance path/native handle. Lưu trạng thái con khi layer cha bật lại, undo/redo và nạp lại detail tile.
- D08: Properties màu đọc semantic source style thay vì màu trắng của material texture; tọa độ dùng native anchor + WCS + delta edit, layer hiển thị tên. Sửa màu/anchor được kiểm với undo. Rotation/units/source color mode đầy đủ vẫn cần audit tiếp.
- D04/D09: phân biệt paper lineweight và geometric width, BYLAYER/BYBLOCK/default; ribbon variable-width, giữ centerline zero-width ở polyline trộn. Overlay Three giữ picking/snap/source buffers. SVG/PDF có cubic curves và caps/joins/width; DXF giữ control-point SPLINE, knots/weights. NURBS de Boor và sampling/length có budget; fit-only/discontinuous spline chưa hỗ trợ.
- Sửa lỗi chặn viewer: bổ sung export resolveDrawingFontFamily và resolveStyleColor, đồng bộ bridge/public.

## Giới hạn phải giữ mở

WebSocket dùng event hub trong một API process; chưa có broker nhiều replica/event log bền vững. Reconnect phục hồi trạng thái hiện tại bằng HTTP, không replay mọi tiến trình trung gian. Chưa có API hủy worker; dừng chờ chỉ hủy phía FE.

PDF vẫn first-page vector subset, chưa đủ XObject/font text/clipping/transparency/OCMD cho mọi file. SVG CSS/clip/filter và advanced text chưa đầy đủ. 74 OCG trong PDF không chứng minh tương đương 78 CAD layer của DWG. White mask/hatch thật được giữ; không xoá mọi geometry trắng để tạo hình giống tham chiếu.

Lineweight chưa có CTB/STB đầy đủ, overlay butt segment chưa đủ mọi join/cap/dash tương đương CAD; NURBS sampling dùng kiểm tra chord hữu hạn, chưa phải chứng minh sai số toàn miền. Native GROUP/layer filter tree và toàn bộ nested Properties vẫn còn backlog. Chưa có DWG writer, DWFx/full BRep hay mọi đời DWG; strict export vẫn không được mở.

## Kiểm chứng

- Python: **75/75 test qua**, bật `CAD_INTEGRATION=1` với DB/bucket QA riêng. Gồm owner isolation, Origin/session/logout WS, queued deletion terminal event/revision, Mongo/MinIO version/key lifecycle, PDF/SVG paper rule, mixed polyline width, native annotation context và rational spline. Log local: `cad-native-converter/out/day27/python-integration-final.log`.
- FE: lint, TypeScript, production build qua; **16 unit/locale test**, **5 Playwright test** qua. Playwright gồm input pan/wheel, child visibility + undo, source color/WCS anchor + edit/undo, black-ink theme + undo/export, detail tiles, text snapshot và đầy đủ version/rebuild/download/delete. Log local: `cad-native-view/.logs/day27/e2e-final.log`.
- Corpus API Docker: **31/31 chuyển THREEJSVIEW thành công**, 31 hash nguồn giữ nguyên. Vinmec 57.914.016 byte, 156 tile, gần 890 nghìn source entity; tối ưu frame sampling giữ cùng mẫu và giảm từ 898,98 xuống **620,03 giây**. [Báo cáo từng file, warnings và unsupported](../evidence/corpus-api.json).
- Trình duyệt thật: đúng viewer ECS `b38c2a3bd99845948015a6f7ea83b6dd`, nguồn SHA `0e66cbf4795b2c76e4448c47baf4896242fa88ededd351bef2b7e1f532cbf70c`. Rebuild vẫn job `9bffbdb40e78449fbe354a9e3b752dd5`, generation 3/revision 9, viewer tự tải lại khi sạch. Đúng PDF `c4cca5b7390b47d98a943220849ac1f3`, SHA và bytes trong [verification.json](../evidence/verification.json).
- X handle `20266BA` chọn bằng click thật, layer Revision; A/1 `2028C49`/`2028C4E` và vòng tròn `19AE8` hiện ở scale 1:100. [Trước](../evidence/ecs-roi-before.png) và [sau](../evidence/ecs-roi-after.png) cùng camera `[-120981.041823,16482.454001,88246.385550]`, viewport 1440×900. Đây là đối chiếu ảnh người dùng; chưa là kiểm chứng native AutoCAD cho toàn file.
- Text xanh `202869D`: click thật, Properties hiển thị `#00ff00`, tên layer `E1-ELEC_NOTES-HEADINGS_GR025CN` và native anchor `[16079.070833011414,71696.39592736826,0]`, đối chiếu trực tiếp geometry MTEXT trong bản extract nguồn. [Ảnh Properties](../evidence/green-properties.png). [Tree có action con](../evidence/layers-children.png); Click eye và fit của leaf LWPOLYLINE `17B72` trên UI thật: node ẩn vẫn fit đúng tâm (`focusDistanceXZ=0`); Undo khôi phục visible. Test hồi quy thêm cho hidden-node fit đã qua. Scope native GROUP/filter và mọi tiled visibility vẫn mở.
- PDF nguồn: [viewer trên nền tối](../evidence/pdf-after.png), 2.020 đối tượng/74 OCG. Xuất ECS sang PDF/SVG bằng native CLI mới; PDF mở bằng PyMuPDF QA độc lập, có X/A/1 và text trong [ảnh ROI](../evidence/ecs-pdf-independent.png). Lineweights DWG → PDF/SVG/DXF chạy, PDF có alpha trống ngoài nét; [ảnh PDF độc lập trên nền trắng để review](../evidence/pdf-lineweights-independent.png). PyMuPDF/Pillow chỉ dùng QA ngoài production; không thêm dependency runtime.
- WebSocket thật: queued/running/succeeded revision 4/5/6 được quan sát; rebuild sau revision 7→9 tự cập nhật viewer. Đóng kết nối rồi reconnect: `disconnected → ready`, chỉ **một GET snapshot**; khoảng idle 14,5 giây có **0 GET job**. Sau restart Docker, cùng session reconnect được. Không lưu cookie/token/presigned URL.

## Tiếp tục từ đây

1. Giữ D02/D03/D04/D07/D08/D09 partial theo bảng README; mở rộng fixture đúng phần còn thiếu, không viết lại event hub hoặc nhánh annotation đã có.
2. D02: kiểm thêm PDF Form XObject/font/clip/OCMD và nested resources; định lượng omitted operator theo page/layer. Các nhánh unsupported phải có report trước khi mở rộng capability.
3. D07/D08: kiểm parent/child visibility qua unload/reload nhiều tile, duplicate/mirrored INSERT, native GROUP/filter và rotation/units/BYLAYER/BYBLOCK trong Properties. BBox/glyph selection ngoài scope đã xác minh không được tự coi xong.
4. D04/D09: independent QA cho CTB/STB và plot/layout scale, joins/caps/dash, fit-only/discontinuous spline và curved hatch. Giữ strict export blocked.
5. B01–B13: tiếp tục theo [backlog](../04-consolidated-backlog.md); DWG writer, DWFx và full BRep chưa có. Không đổi nhãn capability hoặc đuôi file để coi đã triển khai.

## Môi trường bàn giao

Docker converter/worker + MongoDB + MinIO + Mailpit đã build và healthy; không còn job QA đang chạy. FE dev `http://localhost:5173` được giữ chạy; production build mới ở `cad-native-view/dist`. Browser helper QA đã được đóng riêng sau kiểm tra; nguồn/tài khoản người dùng giữ nguyên. Tài khoản/cookie không đưa vào docs. README hướng dẫn WS/proxy/rebuild đã cập nhật. Không stage/unstage/commit trong đợt này; index của workspace được giữ nguyên.
