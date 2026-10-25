# ECS display — đợt sửa ngày 25/10/2026

Đã triển khai subset dưới đây sau khi đăng nhập và mở đúng hai URL người dùng cung cấp.
Không lưu credential, cookie hoặc signed URL trong tài liệu/fixture.

## Dữ liệu kiểm tra

- Native: `/viewer/b38c2a3bd99845948015a6f7ea83b6dd`, `ECS Symbols & Layers-init.dwg`, 767854 bytes, 78 layers.
- Reference: `http://localhost:3100/oda-editor?fileId=be%3A6ad8ce4480ca811860fd9610`, cùng tên/kích thước, UI V1.
- Source native SHA256: `0e66cbf4795b2c76e4448c47baf4896242fa88ededd351bef2b7e1f532cbf70c`.
- Reference chưa tải được original để so SHA (URL nguồn trả 403); đối chiếu thêm native handles và geometry. Không coi SHA reference đã xác minh.
- Job cũ: `49f73fb949394b52806a793e3c900f72`; không xóa/ghi đè nguồn hay artifact cũ.
- Job cuối đã mở lại: `9bffbdb40e78449fbe354a9e3b752dd5`, succeeded; 31635 display objects và 78 layers. Job thử `51e477d251be46a086e860e5f36908ee` từng failed do nhánh geometry=null, đã sửa và có regression riêng; không xóa lịch sử lỗi.
- Build `cad-native-display-0.2`, CADVIEW profile `diagnostic-display-0.2`. Bridge mới hỗ trợ `LineSegments`; reader/bridge cũ cần nâng cấp cùng.

## Đã sửa và kiểm tra

1. **Font:** packet Linux dùng `LiberationSans`, browser trước đây không tải/ánh xạ font này và rơi vào serif. FE chờ font assets rồi dùng CSS family đã đăng ký. Tiêu đề đậm ba dòng được giữ, không ép toàn bản vẽ về một font.
2. **HATCH:** đưa boundary/pattern vào shared scene, scan clipping even/odd và islands, solid fill bằng trapezoid, OCS/block transform, giới hạn output. 39 occurrence HATCH của mẫu có hình hiển thị. Batch các nét để giảm số object.
3. **LTYPE:** đọc 17 bảng kiểu nét, BYLAYER/BYBLOCK và entity/global scale; đọc LTSCALE=100 từ header prefix. Dựng dash/gap và complex text T/P/C/LV/ELV/HV/U/EX trong tọa độ bản vẽ. Giữ analytic source cho phép đo; decoration không tạo snap.
4. **Dimension/leader:** mở anonymous dimension blocks cho 8 dimension; đọc prefix DIMSTYLE và DSTYLE overrides để dựng leader thẳng/custom arrow blocks. Hình display-only không cộng vào chiều dài native.
5. **MULTILEADER:** bộ đọc whitelist cached display khôi phục 56 primitive của 18 occurrence. Đây là cached display, không phải codec ngữ nghĩa MULTILEADER đầy đủ; native unsupported vẫn được báo.
6. **Reconvert:** `POST /v1/drawings/{id}/conversions` nhận `{ "force": true }` để tạo job mới sau khi ready. Mặc định vẫn reuse job; queued/running không nhân đôi. Owner checks và nguồn immutable giữ nguyên.

Đã thao tác mở bảng layer, zoom layer hatch, zoom canvas và reload viewer thật. Ảnh trước/sau và mẫu geometry tại `out/fidelity-live/` (ignored). Ảnh tham chiếu và native khác camera; không dùng chúng làm pixel-diff oracle.

Reload cuối tải đúng job mới, không có pageerror. Bật/tắt layer `E5-DATA-TRAY-HATCH_R025CN` bằng nút UI thật rồi khôi phục; layer có 12 object sau batching, bằng reference (206 object trước batching).

Kiểm tra: Windows Python 47 tests, 45 pass/2 integration skip; Docker Linux 47 tests, 41 pass/6 skip theo môi trường. Riêng contract test MongoDB/MinIO thật gồm `force`, ownership và immutable source pass khi chạy trong container với endpoint `minio:9000`, database/bucket test riêng. Frontend `npm run build` và `npm run lint` pass. Docker API/worker rebuilt và healthy.

Trong kiểm thử Windows phát hiện atomic replace JSON bị reader giữ file ngắn hạn; bổ sung retry PermissionError giới hạn, giữ nguyên file JSON cũ tới khi replace thành công, và regression. Artifact CADVIEW của mẫu khoảng 80.6 MB (cũ 75.2 MB); tối ưu tải/packet còn là backlog, không tuyên bố đạt performance gate.

HATCH handle **17CFA**: 34 endpoint native và 34 endpoint reference, sai số đối xứng nearest endpoint tối đa **0.348 drawing unit** sau mapping reference `(-x*1000,z*1000,y*1000)`. Đây là kiểm tra một hatch, không chứng nhận mọi layer. Fixture nhỏ của hatch/LTYPE/proxy được lưu trong `tests/fixtures/ecs-display.json`.

## Giới hạn còn mở

- 7 SPLINE và 1 LEADER cong chưa dựng; không nội suy đoán rồi báo chính xác.
- MULTILEADER chỉ phục hồi cached display; edit/replay native chưa có.
- SHX/custom glyph, complex shape linetype, phase/polyline generation nâng cao, variable width/lineweight/plot/layout đầy đủ chưa được chứng minh.
- HATCH gradient/spline boundary hoặc vượt budget trả unsupported; không thay bằng hình gần giống.
- SVG/DXF là profile subset riêng; đợt sửa CADVIEW không chứng nhận export CAD fidelity.
- Chưa hoàn tất same-camera overlay R01–R04, click/snap/edit/export tất cả layer và independent AutoCAD OPEN/AUDIT.

Do đó [plan 22](../22-ecs-layer-fidelity-repair-plan.md) vẫn ở docs; chỉ báo cáo đợt sửa đã kiểm chứng được đưa vào finish.

Tham chiếu định dạng: [ODA DWG specification 5.4.1](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf), dùng làm tài liệu, không sao chép implementation CAD. Không thêm runtime dependency CAD; pypdf chỉ được dùng đọc spec trong môi trường nghiên cứu.
