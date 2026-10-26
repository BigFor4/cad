# Plan sửa các yêu cầu mới

Plan/gate gốc được giữ bên dưới. **Đã có triển khai:** xem [trạng thái hiện tại](README.md) và [báo cáo thực thi](finish/implementation.md); không dùng câu trạng thái ban đầu để suy ra chưa có code. Các mục partial tiếp tục theo phần còn lại trong báo cáo.

## D00 — Baseline và phân loại lỗi trước sửa

- Ghi dữ liệu ở cuối [audit](01-audit.md), chụp DWG/PDF/SVG và ảnh chuẩn ở cùng ROI. Dựng issue catalog theo source/version/handle/instancePath, không theo tên mesh tự sinh.
- Vùng kiểm: toàn trang PDF; tam giác vàng/chữ X/callout A/1/leader; MTEXT có màu; đường tròn/cung/ellipse/spline/bulge; nét có lineweight/width.
- Phân biệt native layer, INSERT, GROUP, OCG PDF, UI group, render batch. Theo dấu decoder → canonical scene → packet → renderer → selection/Properties → export.
- Lưu ảnh trước sửa và giá trị native/resolved/rendered. Nếu thiếu tài nguyên font/XREF hoặc ground truth, ghi thiếu và tiếp tục nhánh độc lập.
- Gate: từng ảnh lỗi có fixture/identity và cách tái hiện; không đóng D00 bằng một ảnh toàn bản vẽ không đọc được chi tiết.

## D01 — WebSocket theo người dùng, bỏ poll dày

Thiết kế/contract/gate chi tiết ở [03-user-job-websocket](03-user-job-websocket.md). BE gửi thay đổi trạng thái của job cho **owner đã xác thực**, FE dùng một kết nối chung để cập nhật thư viện/modal/viewer. Không gửi `userId` tùy ý để chọn phòng. Job cùng ID sau rebuild phải có revision/generation để không bị event cũ ghi đè.

Gate: bình thường không còn GET job 500 ms; hoàn tất mới tải report/artifact; reconnect nhận lại trạng thái đúng, hai user không nhìn thấy job của nhau.

## D02 — PDF thiếu nội dung/layer

1. Xác nhận PDF là nguồn độc lập hay do app export; cùng DWG/version/layout/plot visibility. Đếm OCG khai báo, OCG có nội dung, geometry/text render và omission theo từng tầng.
2. Truy các operator bị bỏ: Form XObject `Do`, resource inheritance, nested CTM/graphics state, marked content/OCMD và visibility, text/font/ToUnicode, clip, paint order. Sửa nguyên nhân gây mất nội dung trên fixture thật trước, rồi mở rộng theo B05.
3. Native PDF OCG phải được giữ identity và trạng thái hiển thị. PDF không có OCG thì hiển thị layer recovery/default rõ ràng; không tự bịa layer DWG từ màu.
4. Bổ sung report per page/layer/operator với số lượng bỏ và lý do; không chỉ trả `unsupportedTypes={}` khi operator chưa hỗ trợ làm mất nội dung.
5. Kiểm tra cả nguồn PDF và đường DWG → export PDF → mở độc lập → import lại. Self-roundtrip không đủ chứng minh đúng CAD.

Gate: vùng có nội dung trong PDF tham chiếu phải xuất hiện, OCG toggle đúng; phần chưa hỗ trợ có omission rõ và không được gắn nhãn full fidelity. Không lấy việc tạo được 242 render objects làm gate.

## D03 — Bỏ nền trắng PDF/SVG và các định dạng khác

- Mặc định scene dùng theme workspace thống nhất, không đổi trắng chỉ dựa vào extension. Phân biệt nền scene, giấy/page backdrop do app thêm và fill trắng là đối tượng thật.
- Nguồn/export SVG: canvas trong suốt, không chèn rect trắng. PDF không có transparency canvas tương tự SVG: không vẽ thêm nền giấy trắng vào nội dung; PDF viewer độc lập vẫn có thể hiển thị trang trắng.
- Không xóa hàng loạt mọi rect/polygon màu trắng: có thể là mask, ký hiệu hoặc nội dung cần giữ. Nếu cần ẩn paper rectangle từ nguồn, dùng quy tắc/provenance xác minh được và có cách giữ nguyên bản gốc.
- Trên nền tối, giữ dễ đọc các nét/text đen của bản plot bằng display-theme policy có thể đảo về màu gốc; không sửa màu native hoặc làm Properties/export lệch theo theme. Kiểm alpha, hatch trắng, text mask và fill thật.

Gate: PDF/SVG/DWF/DWG không bị tự áp nền trắng; không mất nội dung trắng hợp lệ; transparent SVG được kiểm trên nền tối/sáng. PDF page background được ghi rõ, không hứa PDF viewer tự trong suốt.

## D04 — Độ dày nét và polyline width

- Phân biệt **lineweight** (plot/paper mm), **polyline width** (đơn vị hình học, constant/start/end), extrusion thickness và screen width. Không dùng một `linewidth` thay cho cả bốn.
- Giữ giá trị nguồn, BYLAYER/BYBLOCK/default/override và resolved value trong scene/packet; đọc DXF 370, 43, 40/41 theo đúng record, DWG code mapping và inheritance qua INSERT; PDF `w/J/j/M/d` và SVG stroke/cap/join/miter/transform/dash.
- Bỏ hardcode độ dày SVG/PDF; tách display/plot policy và hỗ trợ WebGL stroke bằng geometry khi cần. Polyline biến thiên/bulge phải giữ bề rộng qua góc nối; không đổi metric centerline vì vẽ rộng hơn.
- Với nonuniform/mirror transform, xác định stroke transform và units trước khi dựng outline. Không đổi mọi nét mảnh thành đậm để che mất dữ liệu nguồn.

Gate: fixture nét mảnh/đậm, width thay đổi và inheritance có số native đúng; renderer/SVG/PDF/DXF giữ tương quan và đơn vị; cap/join/dash đúng, không có spike hoặc đứt đoạn bất ngờ.

## D05 — Chuột giữa chỉ pan, lăn chuột mới zoom

- Tái hiện click/hold/drag nhanh/chậm, hai lần nhấn giữa, pointer capture/lost capture, release ngoài canvas, Shift và OS autoscroll.
- Dò toàn bộ handler, loại implicit fit từ middle auxclick/dblclick và mọi đường middle drag → zoom. Giữ fit ở nút/command rõ ràng. Nếu có orbit, chỉ hoạt động khi chọn chế độ orbit tường minh, không tự đổi pan mặc định.
- Pan dịch camera/target cùng độ dịch và giữ khoảng cách, projection/FOV/zoom; không gọi focus/fit khi pointerup. Wheel zoom giữ anchor con trỏ; không thay hành vi touch/pinch ngoài scope khi chưa test.

Gate Playwright bằng input thật: middle drag làm dịch hình nhưng không đổi kích thước đối tượng; hold/middle double-click không fit; wheel mới đổi scale; thả chuột ở ngoài rồi quay lại không kẹt trạng thái.

## D06 — Chữ X/tam giác/callout theo ảnh 4

- Đối chiếu ảnh 3/4: vị trí và kiểu chữ X trong tam giác vàng, tam giác, leader/arrow, callout tròn A/1 bên cạnh, dashed circuit ID và khung trang.
- Tìm handle, native type, text style, layer gốc/effective layer, block definition/INSERT path, OCS/WCS, attachment/alignment, width factor, font metric, visibility và cached proxy liên quan. Xác minh là lỗi text/layout, layer inheritance, primitive thiếu hay clip; chưa giả định chỉ do layer.
- Sửa từ nguồn gây sai; không thêm X/circle A/1 hoặc tọa độ cố định vào FE theo riêng file ECS. Phần thiếu phải được truy tới native entity/proxy đã xác thực.

Gate: cùng source/layout/ROI với ảnh 4, đủ ký hiệu cần có, X đúng bố trí theo font/anchor native; hide/show, click selection, reload và export không làm dịch hoặc nhân đôi ký hiệu. Nếu ảnh chuẩn chứa dữ liệu không có trong nguồn, ghi khác biệt thay vì vẽ bù.

## D07 — Eye và zoom ở mọi node con

- Thêm visibility/fit cho entity và các node group/INSERT có con; icon/aria/tooltip đủ 9 locale. Không gom theo màu. Node root layer có native swatch, không lấy màu entity cuối làm màu cả layer.
- Hợp đồng handle: chọn node, đổi visibility node và zoom bounds node theo stable identity; hỗn hợp visible/hidden có trạng thái trung gian. Group toggle tác động đúng descendants; layer cha ẩn vẫn làm con invisible dù con đang bật.
- Giữ visibility gốc, undo/redo và context isolate; kiểm các fragment chung một entity, block lồng và group chồng lấn, không đổi visibility của instance khác cùng block.
- File tiled: node chưa nạp không được báo “không có geometry”; dùng metadata bounds hoặc báo cần tải vùng. Giữ state theo ID khi unload/reload, không tạo render-object ID mới làm mất state.

Gate: chọn/eye/zoom đúng entity/group; bật con không phá layer cha; zoom chỉ bounds con, không fit toàn file; tree pagination/search và keyboard không làm action nhảy nhầm node.

## D08 — Properties đúng màu, layer, tọa độ và thuộc tính

- Model UI tách `sourceColorMode` (BYLAYER/BYBLOCK/explicit), source ACI/truecolor, resolved color và display/highlight color. Texture tint trắng không được dùng thay semantic text color; orange highlight không được ghi ngược vào nguồn.
- Hiển thị tên layer kèm ID/handle khi cần tra cứu; màu layer dùng record LAYER, entity dùng override/inheritance của chính entity. Layer xanh + explicit white có thể hợp lệ, phải trình bày rõ.
- Vị trí: nêu rõ insertion/start/center/anchor nào được hiển thị, đơn vị WCS và transform qua INSERT. Không lấy tâm mesh/glyph texture, GPU origin-relative hoặc local rotation làm tọa độ native.
- Kiểm rotation/extrusion/height/width/spacing/alignment/opacity và độ chính xác số; multi-select khác giá trị phải hiện mixed, không ghi `#ffffff` mặc định hoặc 0 giả.
- Edit Properties cập nhật canonical data → renderer → snapshot/export nhất quán, có undo/redo; object display-only khóa trường không bảo toàn được.

Gate: click thật text xanh/đỏ/trắng và line cùng layer; so native + resolved + UI + export; nested rotated/mirrored INSERT và text centered giữ đúng anchor khi đổi màu; mở lại đúng version không lấy Properties stale.

## D09 — Curve fidelity cho DXF/SVG/PDF

- Bộ fixture: ARC/CIRCLE/ELLIPSE, SPLINE hợp lệ/weights/knots, polyline bulge dương/âm/kín, cubic/quadratic Bézier, SVG arc flags/transform, PDF `c/v/y`, nét width thay đổi và block nonuniform/mirror.
- Giữ biểu diễn analytic trong canonical scene khi nguồn có; DXF xuất lại ARC/ELLIPSE/SPLINE/bulge theo profile; SVG dùng A/C/Q hoặc tương đương chính xác; PDF dùng Bézier đủ sai số công bố. Không lấy tessellation của viewport làm native curve khi metadata còn nguyên.
- Display tessellation adaptive theo chord error/angle/units và scale, có điểm đầu/cuối chính xác, continuity và tài nguyên giới hạn. Khi chạm budget phải báo degraded/unsupported, không âm thầm làm đường rất gãy.
- Kiểm seam 0/2π, stroke cap/join/dash phase, self-intersection/holes và fill rule; lỗi nét đen có thể từ winding/degenerate triangle/numeric, không chỉ do số segment.
- Ấn định tolerance sau khi biết units và ROI; ghi vào report. Đo max deviation/bounds/tangent/closure theo profile, kiểm ở nhiều zoom. Không giảm tolerance toàn hệ thống mù quáng để đổi lỗi góc cạnh lấy treo máy.

Gate: fixture số và ảnh ở cùng scale qua DXF/SVG/PDF, không spike/lỗ/đứt seam/dash lệch; mở bằng renderer/CAD độc lập trong QA và giữ performance/corpus. Strict/native chưa đủ coverage vẫn bị chặn.
