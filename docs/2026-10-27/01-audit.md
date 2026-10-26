# Audit trước khi sửa tiếp

> Cập nhật sau thực thi: xem [README trạng thái](README.md) và [báo cáo + bằng chứng](finish/implementation.md). Phần bên dưới giữ audit/thiết kế/gate ban đầu; không phải mọi mục đã được đóng.


Audit này đọc code và báo cáo đang có trong workspace. Ảnh mới do người dùng cung cấp là bằng chứng lỗi quan sát; lượt lập plan chưa mở lại trình duyệt hoặc chạy lại toàn bộ test. Không gọi các giả thuyết dưới đây là nguyên nhân đã chứng minh trên file thật.

## Mốc đã có bằng chứng trước đó

| Phần | Đã làm trong scope nào | Điều chưa được chứng minh |
|---|---|---|
| Auth/storage | Python converter có account/session/ownership; MongoDB + MinIO; FE login/register/locale/eye toggle | Không thay thế kiểm tra owner isolation cho socket mới |
| Version/library | Active/default/explicit version, rebuild cùng job/key, menu/modal/download/delete | Cần regression khi thêm event/revision, không coi lifecycle sẽ tự đúng |
| Reader | AC1021/AC1024/AC1032 subset; 31/31 mẫu có artifact hiển thị | Không phải mọi entity, mọi đời DWG hoặc đủ nội dung PDF |
| DWF/3D/Vinmec | DWF hai trang; ACIS wireframe; Vinmec overview + 150 tile, tối đa 4 tile cần xem | DWF plot semantics, BRep, entity fidelity và editing/export lớn còn thiếu |
| Text/selection | Center/spacing/font resource, glyph outline selection, snapshot alignment đã sửa một số trường hợp | Chưa mọi alignment/font/SHX; chưa xác nhận vùng X và toàn bộ Properties |
| Display/export | Một phần HATCH/LTYPE/dimension/cached MULTILEADER; SVG/DXF/PDF/CADVIEW subset | Full style/lineweight/curve/OCG/plot và native replay chưa đủ |
| UI/docs | Cây layer/entity/INSERT, header gọn, README và docs locale | Node con chưa có eye/zoom; hiển thị Properties cần sửa theo ảnh mới |

Nguồn: [F12–F15](../finish/2026-10-25-account-storage-docker.md), [F16](../finish/2026-10-25-ecs-display.md), [F17–F18](../finish/2026-10-25-versions-exports.md), [F19](../finish/2026-10-25-text-export-ui-subset.md), [F20](../finish/2026-10-25-corpus-display-readers.md).

Mốc gần nhất ghi **65 Python pass, 4 Playwright pass, 13 FE client/i18n pass, build/lint pass**; đây là kết quả lần trước, không phải test vừa chạy trong lượt plan này.

## Code hiện tại xác nhận được gì

| Yêu cầu mới | Vị trí đọc | Kết luận audit | ID |
|---|---|---|---|
| GET job liên tục | `cad-native-view/src/lib/cadNativeClient.ts`, vòng chờ job mặc định `pollIntervalMs=500`, timeout 16 phút | Poll có thật; chưa thấy route/socket thay thế trong đường này | D01 |
| PDF thiếu nội dung | `cad_native/pdf_input.py`, `Document.first_page`, interpreter cuối file | `Do`, `Tj/TJ`, clip và shading có nhánh unsupported; nhiều graphics/text-state operator bị bỏ qua; có BDC/EMC subset | D02 |
| Nền trắng | `cad-native-view/src/lib/threeEditor.ts`, nhánh `sourceFormat` khi load | PDF/SVG/DWF bị đặt `#ffffff`; đây là nền scene, chưa xác định có thêm hình chữ nhật giấy trắng trong nguồn hay không | D03 |
| Độ dày | `cad_native/decode.py`, `dxf.py`, `presentation.py`, bridge | Có `lineweightCode`, polyline widths; writer SVG đặt `0.7`, PDF đặt `0.3 w`; chưa có pipeline stroke đồng nhất | D04 |
| Pan bị zoom | `EditorControls.js`, `Viewport.js` trong FE public/Three/js | Mouse giữa có PAN; đồng thời auxclick detail=2 và middle dblclick gọi `setView('fit')`; cần tái hiện cả hold/drag/double-click | D05 |
| Chữ X/ký hiệu lệch | Ảnh 3 so với 4; file ECS ID bên dưới | Chưa truy được handle/INSERT/font của X và callout A/1; chưa đủ cơ sở nói riêng lỗi layer | D06 |
| Node con thiếu nút | `src/components/LayersPanel.tsx`, `LayerTree` | Có chọn/expand/pagination, chưa có eye và fit riêng ở node con | D07 |
| Properties sai màu/vị trí | `threeEditor.ts`, `selectionProperties` | Màu đọc `textColor` hoặc material tint; layer trả ID; vị trí lấy world position của mesh rồi đổi trục; cần đối chiếu native insertion/frame | D08 |
| Đường cong xấu | `pdf_input.py`, `svg_input.py`, `scene.py`, `presentation.py`, `dxf.py` | PDF cubic chia đoạn theo chiều dài, cap 256; export display có đường cong đã tessellate. Chưa có gate sai số xuyên format | D09 |

Không kết luận layer xanh thì mọi entity phải xanh: entity có thể override màu hoặc BYBLOCK. Màu highlight cũng không phải màu nguồn. Text texture có thể chứa màu thật trong khi material tint trắng; cần Properties thể hiện đúng semantic và resolved color.

## Những kết luận cũ cần đọc lại đúng phạm vi

- Plan 23 từng ghi 27/31 và DWF chưa đọc được; F20 sau đó ghi 31/31 có display subset. Không mở lại nhiệm vụ “cho bốn file có artifact” như việc chưa làm, nhưng full fidelity của chúng vẫn mở.
- “PDF mẫu convert được” chưa đóng gate PDF pages/OCG/Form/text/clip. 74 layer ở UI hoặc job `succeeded` không chứng minh đã render đủ nội dung.
- “Cây layer đã có” không đồng nghĩa node con đã có visibility/zoom, native GROUP hoặc filter tree đầy đủ.
- “Đã sửa text” chỉ chứng minh các case trong F19; ảnh mới của X/Properties và khác biệt glyph/line-height cần mở lại theo đúng handle/ROI.
- “Đã sửa bounds SVG/PDF” không đóng lỗi nền trắng, source outliers, layout registration hay độ dày/curves mới.

## Dữ liệu cần thu ở D00

Bản chính: `http://localhost:5173/viewer/b38c2a3bd99845948015a6f7ea83b6dd`. Lấy active version thực tế khi mở link không có `?version`; ghi source SHA, version ID, job ID, attempt/build/rebuild marker, artifact hash, units/layout/layer state/font hashes và browser viewport.

PDF có cùng tên chưa chắc cùng phiên bản hay cùng layout DWG. Lấy ID/SHA của PDF và SVG thực sự đang xem; đối chiếu nguồn/plot settings trước khi so layer count hoặc ảnh. Ảnh 4 là chuẩn thị giác người dùng cung cấp, cần đăng ký cùng ROI/tỷ lệ; không đo trực tiếp pixel giữa hai ảnh khác zoom.

Link đối chiếu đã được người dùng cấp trong lịch sử: `http://localhost:3100/oda-editor?fileId=be%3A6ad8ce4480ca811860fd9610`. Chưa xác nhận lại cùng source/version với ảnh mới. Ảnh đính kèm mới hiện là tài liệu hội thoại, chưa được lưu thành fixture độc lập trong folder này; D00 cần lưu đúng ảnh/reference được phép truy cập để agent sau không phụ thuộc vào trí nhớ hội thoại. Không lưu thông tin đăng nhập vào tài liệu.
