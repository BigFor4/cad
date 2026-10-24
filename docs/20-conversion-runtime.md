# Conversion runtime và bridge viewport

Trạng thái 24/10/2026: bản triển khai giới hạn của plan 19, tự viết bằng Python stdlib. Docs UI tại http://127.0.0.1:8099/docs, OpenAPI `/openapi.json`. Chạy `sh run.sh` hoặc `py -m cad_native.server` trong repo.

## 1. Cặp format thực sự chạy được

| formatForm | formatTo | Giới hạn |
|---|---|---|
| DWG | SVG, DXF, THREEJSVIEW | Reader một phần AC1021/AC1024/AC1032 |
| DXF | SVG, DXF, THREEJSVIEW | ASCII subset, chưa expand BLOCK/INSERT |
| THREEJSVIEW | SVG, DXF, THREEJSVIEW | Snapshot/packet có schema; geometry recovery |

7 hướng khác format và 2 hướng normalize cùng format. DWG → DWG chưa hỗ trợ. Các key DWF, DWFx, SVG, PDF vẫn được đăng ký nhưng chưa có reader; chưa có writer DWG/DWF/DWFx/PDF. Route chưa có trả 422 `UNSUPPORTED_CONVERSION`; không fallback. `strict-native` trả `STRICT_EXPORT_BLOCKED`. Mọi report ghi `complete=false`, chưa đối chiếu AutoCAD độc lập.

## 2. Upload → preflight → conversion → artifact

Upload raw bytes, không multipart, không server path/URL từ client:

Đây là cách **gửi file content**: body có thể đến từ Buffer/stream biết độ dài của BE, không bắt buộc BE có file trên ổ đĩa. Cách thứ hai **gửi URL để service download** đã được thiết kế trong [plan 21](21-content-and-url-source-plan.md); `POST /v1/documents/from-url` hiện chưa có handler. Cả hai cách sẽ hội tụ vào sourceVersionId và giữ nguyên request conversion bên dưới. Xem request/job/error schemas ở `/openapi-proposal.json` và mục “Hai cách gửi file nguồn” trên docs UI.

```sh
curl -X POST 'http://127.0.0.1:8099/v1/documents?formatForm=DWG' \
  -H 'Content-Type: application/octet-stream' \
  --data-binary '@E1 - Standard/ECS Symbols & Layers-init.dwg'
```

Response 201 có `sourceVersionId`, `sha256`, `immutable`. Dùng ID đó trong `request.json`:

```json
{
  "sourceVersionId": "ID_FROM_UPLOAD",
  "formatForm": "DWG",
  "formatTo": "THREEJSVIEW",
  "mode": "geometry",
  "targetOptions": {
    "profile": "diagnostic-analytic-0.1",
    "curveTolerance": {"value": 1, "unit": "drawing-unit"}
  }
}
```

```sh
curl -H 'Content-Type: application/json' --data-binary @request.json \
  http://127.0.0.1:8099/v1/conversions/preflight
curl -H 'Content-Type: application/json' --data-binary @request.json \
  http://127.0.0.1:8099/v1/conversions
```

Preflight kiểm route/options/source identity, **chưa parse nội dung**; job vẫn có thể thất bại. Submit 202 có `id`, `statusUrl`. Poll `/v1/jobs/{id}`, tải URLs trong `artifacts` khi succeeded. Mỗi job chỉ công bố một target `output.svg`, `output.dxf` hoặc `view.cadview`, kèm `report.json`, `metrics.json`. Job thất bại không công bố artifacts. SHA256 được kiểm lại trước worker đọc source.

Khi cấu hình `CAD_API_TOKEN`, thêm bearer cho `/v1/*`. BE chịu trách nhiệm ánh xạ quyền user → sourceVersionId/jobId; service hiện chưa có tenant model. Giới hạn upload 128 MiB, JSON request 64 KiB, conversion 200.000 expanded entities, packet 128 MiB/manifest 96 MiB. Reader inventory CLI vẫn dùng cho file lớn hơn profile conversion.

## 3. Options và fidelity

| Target | Profile | Options bổ sung |
|---|---|---|
| SVG | `static-2d-subset` | `paper` boolean, mặc định true |
| DXF | `ascii-ac1024-geometry-subset` | `version: "AC1024"` |
| THREEJSVIEW | `diagnostic-analytic-0.1` | Không có version/native replay |

`curveTolerance` dùng chung, phải có `{value,unit}`; value dương, unit `drawing-unit` hoặc đúng unit nguồn. Chưa có calibration. `mode` nhận geometry/presentation; cả hai vẫn chịu giới hạn cùng codec, presentation chưa chứng nhận print fidelity. Không nhận `formatFrom`, `targetFormat`, array hoặc `all`; options thuộc target khác bị từ chối.

Metric tính curve/segment theo expanded occurrences, WCS 3D, gồm cả entity ẩn; loại text/fill edges. `totalMeasuredLength3d` là phần đo được. Layer có entity chưa hỗ trợ thì `totalLength3d=null`; layer trống bằng 0. Bounds metric hiện chỉ từ paths/fills, chưa gồm glyph bounds. Không dùng tam giác chữ hoặc đường tessellation để giả lập native length.

MTEXT hỗ trợ metrics từ font TTF trên hệ điều hành, inline font/bold/italic, wrap theo width, attachment và line spacing cơ bản. Thiếu SHX/shaping nâng cao/columns/stack/plot style; xem issues. SVG vẫn thiếu linetype, lineweight theo plot, variable polyline widths và nhiều entity family. DXF xuất expanded geometry, flatten block, chưa bảo toàn toàn bộ style/draw order; vòng đọc lại bằng engine này không thay thế AutoCAD OPEN/AUDIT.

## 4. THREEJSVIEW ↔ viewport

[Bridge ES module](../integration/threejsview.mjs) dùng Three.js do host truyền vào:

```js
import {decodeView, createView, captureSnapshot, createStaticSnapIndex} from './threejsview.mjs';
const decoded = decodeView(await response.arrayBuffer());
const root = createView(decoded, THREE); // WCS XYZ, Z-up; host cấu hình camera
scene.add(root);
const index = createStaticSnapIndex(decoded.manifest.snapData);
const candidates = index.query(minWcs, maxWcs, {modes: ['midpoint']});
const snapshot = captureSnapshot(root, THREE);
// Upload JSON.stringify(snapshot) với formatForm=THREEJSVIEW, chọn một formatTo.
```

Packet `CADVIEW1`: 8-byte magic, uint32 little-endian JSON length, UTF-8 JSON, padding tới 4 byte, binary buffers. Ma trận scene row-major/column vector; render buffer Float32 relative-to-origin, analytic geometry/snaps giữ số JSON double. Không tương thích ngầm với `native-scene-v3`: phải dùng bridge rõ ràng.

Collector nhận Line/LineLoop/LineSegments/Mesh/Points, matrixWorld, indices, drawRange, visibility, layer ID; loại helper/gizmo. Mesh là triangle geometry recovery, không suy ra solid/block CAD gốc. Material groups/InstancedMesh hiện bị từ chối để bổ sung decomposition riêng. Analytic line/curve metadata được giữ khi position buffer chưa thay đổi; thay đổi topology trở thành geometry recovery. Chữ render bằng canvas texture nhưng export lại geometry MTEXT lưu riêng, không export quad texture thành glyph CAD. Không dùng metadata client để cấp quyền strict-native replay.

Snap tĩnh: endpoint, midpoint, center, quadrant theo entity parameter axes, node/insertion khi có dữ liệu. Midpoint arc là điểm trên cung; ellipse midpoint hiện theo parameter, chưa half-arclength thế giới. Chưa có nearest/intersection/perpendicular/tangent solver và screen-priority policy. BVH chỉ lọc ứng viên; host còn cần projection, visibility và lựa chọn theo pixel.

## 5. Kiểm thử và việc tiếp theo

```powershell
py -m unittest discover -s tests -v
py tools/validate_contracts.py
D:/nodejs/node.exe tools/smoke_docs.cjs
# QA viewer riêng, cần Three.js/Playwright/Chrome có sẵn; không là dependency converter:
py tools/qa_viewer.py --three-root ../p0323-esti-mate-maintenance-frontend/static/Three/build
D:/nodejs/node.exe tools/smoke_view.cjs
py tools/verify_view_roundtrip.py
py tools/smoke_conversion_api.py
```

Các smoke real-file tạo artifact trong `out/`; không đưa bản vẽ hoặc snapshot đầy đủ vào Git. [Bằng chứng mốc này](finish/2026-10-24-conversion-subset.md) · [Checklist và thứ tự tiếp theo](IMPLEMENTATION_STATUS.md). Production BE/FE integration, PDF/SVG registration và đối chiếu từng layer AutoCAD chưa đạt.
