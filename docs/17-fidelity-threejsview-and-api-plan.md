# Plan cập nhật: một target key, fidelity CAD và THREEJSVIEW

Ngày 24/10/2026. Theo yêu cầu mới nhất: **mỗi request có một `formatForm` và một `formatTo`** thuộc `DWG`, `DXF`, `DWF`, `DWFx`, `SVG`, `PDF`, `THREEJSVIEW`. THREEJSVIEW nhận snapshot viewport làm nguồn và cũng là output view profile. Ma trận mới là 42 hướng giữa 7 loại; xem [plan viewport input và format pair](19-viewport-input-and-format-pair-plan.md) cho schema/recovery/native replay. Không có batch export.

Codec/THREEJSVIEW và API conversion theo key vẫn là thiết kế, chưa implement. Riêng giao diện tài liệu API hiện có được bổ sung trong lượt này; xem [runtime service](13-running-service.md). Không sửa sibling BE/FE hoặc đưa ODA/SDK/browser conversion vào engine mới.

## 1. Request và nguyên tắc trả kết quả

```json
{
  "sourceVersionId": "server-issued-version-id",
  "formatForm": "DWG",
  "formatTo": "THREEJSVIEW",
  "targetOptions": {
    "profile": "threejsview-v1",
    "layoutId": "model-space",
    "includeHidden": true,
    "includeMeasurements": true,
    "includeSnap": true,
    "snapModes": ["endpoint", "midpoint", "center", "quadrant", "insertion"],
    "curveTolerance": {"value": 0.01, "unit": "drawing-unit"}
  }
}
```

`formatTo: "SVG"` chỉ sinh SVG (một hoặc nhiều page SVG theo profile), key PDF chỉ sinh PDF, key THREEJSVIEW chỉ sinh view package/manifest + resources/sidecar/report liên quan. Không tự xuất các key khác. Client không được gửi array/all/thiếu key; trả 400. Key hợp lệ nhưng source/profile/encoder thiếu trả 422, không fallback. DWG/DXF model units chưa xác định hoặc PDF chưa calibration phải có unit-status/issue; không gắn mm giả.

Hệ thống nhận diện nguồn từ file, chọn reader → canonical model → encoder tương ứng key. `targetOptions` chỉ áp dụng cho key đã chọn. Cache theo owner/source hash/version/resources/build/options; request khác có thể reuse parse snapshot, nhưng vẫn là job độc lập. Giữ nguyên source và artifacts lịch sử.

## 2. Bằng chứng PDF/SVG và các lỗi cần xử lý

Fixture SVG đúng người dùng chỉ định: `data/service/3947debc8d5e4f9cba023e0d66d9aa84/artifacts/preview.svg`; không tự thay bằng preview mới trong `out/ecs`. Fixture PDF: `E1 - Standard/ECS_Symbols_&_Layers-init.pdf`. Hash/metadata trước đây có trong [PDF evidence](validation/2026-10-24-pdf-fixture.json). Chưa chứng minh hai file là cùng revision/projection; cần registration trước pixel diff. Ảnh người dùng là visual acceptance evidence, không phải permission để sửa drawing nguồn.

Các ảnh cho thấy text SVG nhỏ, kiểu chữ khác, dòng “SMALL REV TRIANGLE FOR PAPERSPACE” không wrap như PDF, nét/khung dày, ký hiệu/curve/hatch và cable linetypes khác nhau. Đây là quan sát theo ảnh, chưa là phép đo sai số đã normalize camera/paper/background. Có chênh background trắng/đen và plot-color mode cần tách khỏi geometry mismatch.

Đã rà source `cad_native/svg.py`: text không chọn font-family/font-weight/oblique chính xác từ STYLE; `plain_text` bỏ formatting; chỉ split newline, line spacing cố định 1.2 × height, bbox ước lượng theo số ký tự × 0.65. Default stroke width 1 + non-scaling-stroke chưa thay thế được native lineweight; variable width, nhiều linetypes, ellipse/spline/leader/dimension và hatch phức tạp còn thiếu. Decoder có giữ một số MTEXT width/attachment/spacing/context fields nhưng renderer chưa sử dụng đầy đủ. Đây là code evidence cho kế hoạch sửa, không kết luận mọi lỗi ảnh chỉ do một nguyên nhân.

Đã kiểm đúng SVG chỉ định: 1.230 text elements, không element nào khai báo `font-family` hoặc `font-weight` trực tiếp. Native object MTEXT handle `22453` giữ inline font Arial bold, rectangleWidth 14782.291918549454, height 1000 và lineSpacingFactor 1; renderer chưa dùng box width để wrap và đã loại font formatting. [Evidence theo file/hash](validation/2026-10-24-fidelity-code-evidence.json) là baseline chẩn đoán, không phải bằng chứng đã sửa ảnh.

## 3. Độ dài layer và phép đo

Không coi layer là một đường: báo riêng `geometryBounds` (rộng/cao/sâu), `totalLength3d`, `projectedLength`, `curveLength`, `perimeter`, `area` và measured/unsupported counts. Lineweight, polyline width, text width và layer bbox width là bốn đại lượng khác nhau. Không cộng fill mesh triangle edges, glyph outline hoặc tessellation vertices vào “tổng chiều dài layer”.

Quy tắc aggregation phải chọn native entity/occurrence, model/layout, visibility, XREF và layer0/ByBlock inheritance. Cùng block được INSERT nhiều lần: mỗi occurrence được tính khi policy yêu cầu; không double-count definition + occurrences. GROUP membership chồng nhau không tạo entity mới. Mỗi phép đo trả method/unit/coordinateSpace/tolerance/status và provenance; thiếu metric trả unsupported/null, không 0.

Đo sau full transform. LINE analytic; ARC/CIRCLE analytic khi transform giữ đường tròn; nonuniform scale tạo ellipse, phải tích phân chiều dài ellipse. SPLINE/Bezier đo bằng thuật toán số có convergence/error bounds. Closed polyline bulges giữ arcs đúng chiều, mirrored OCS và wrap qua 0 rad. Tách centerline length khỏi stroke perimeter và visible-clipped length. Chốt chính sách trước khi so với số layer totals của viewer cũ.

## 4. Text/layout/font phải dùng chung cho SVG/PDF/THREEJSVIEW

Một text layout engine tạo glyph/runs/line layout dùng chung, không để browser SVG tự đo một kiểu và Three.js sprite đo kiểu khác. Data: raw content, parsed rich runs, STYLE/font resource hash/family/PostScript name, resolved/substituted status, bold/italic/weight, width factor, oblique, height, tracking/kerning, generation flags, attachment/alignment/baseline, text box width, paragraph margins/tabs/indent, line spacing factor/style, columns, background mask và transforms.

MTEXT: phân tích escaped commands, braces scopes, inline font/height/width/color, stacked fractions, `\\P`, nonbreaking spaces và soft wrap theo actual glyph advance. Phân biệt hard break với wrapped line; width=0 không ép wrap. `AtLeast`/`Exactly` lấy đúng native spacing semantics, không dùng CSS line-height=1.2 cho mọi font. Column width/gutter và annotation context cần profile gate. Text đơn dòng fit/aligned/justify khác MTEXT; không scale cả glyph và bbox hai lần.

Font resolve từ local resources được cấp quyền; thiếu SHX/bigfont/TTF/OTF có explicit issue và fallback status. Không dùng font serif mặc định để gọi là fidelity đạt. Bold native/font face khác stroke outline; không tăng stroke để giả font weight. Baseline/ascent/descent/cap height và actual ink bounds khác font-size; text bbox cần cả logical/ink và line boxes. Khi outline để publish phải giữ text metadata nhưng đánh dấu editable/searchable status đúng; PDF fixture không có font resource thì không suy ra tên font hoặc native string.

Nghiệm thu cụ thể: câu “SMALL REV TRIANGLE FOR PAPERSPACE” đúng số dòng/line breaks/weight/anchor và bbox sau registration; nhãn panel và power outlets đúng baseline/alignment; text quay/mirrored trong block vẫn đúng. Numeric glyph advances/baselines kiểm độc lập với screenshot. Không dùng sample-specific font size hoặc tên entity để chữa triệu chứng.

## 5. Curves, linetypes, stroke và rendering

Canonical giữ analytic arc/ellipse/NURBS/Bezier/bulge và transform; render buffers là derived LOD với tolerance. Fix endpoint/sweep/normal, adaptive subdivision, knot/weights và exact extrema/bounds. Không dùng một số segment cố định cho mọi bán kính/zoom. Drawing order, clip/fill rule/hatch holes và opacity giữ đúng; đường cong snap/measure lấy từ analytic source, không lấy đường viền tessellation.

Lineweight đơn vị plot và polyline width đơn vị drawing phải quy đổi khác nhau theo view/layout; ghi style-space rõ. LTYPE dash/gap/text/shape pattern, phase/scale, PSLTSCALE/layout behavior có gate riêng. Kiểm cả cable/duct linetype chữ T/P/U/EX, variable-width polylines và nét đỏ/đen mảnh trong ảnh. SVG/PDF/native Three buffers dùng cùng resolved styles và layer inheritance, có theme/plot policy riêng để không so sai nền trắng với model dark.

## 6. BE/FE hiện tại — đã đọc source, chưa kiểm production runtime

Các repo sibling chỉ được khảo sát read-only qua CodeGraph; file mới/stale được đọc trực tiếp khi graph không có source hiện hành. Đường đi đang có:

1. BE `src/routes/cadDrawings.routes.ts`: owner/session, DWG upload/version, signed source/artifact URL và `preparedDrawing`; enqueue `ensureDrawingArtifact`.
2. BE `src/service/cadDrawingArtifactService.ts`: `CAD_ARTIFACT_FORMAT = native-scene-v3`; worker Puppeteer mở FE `/oda-preconvert`, stream nguồn qua loopback, gọi `window.convertCadDrawing`, lưu `scene.gz` và stats lên storage, phát `cadDrawingArtifactStatus`.
3. FE `pages/oda-preconvert.vue`: `readDwgScene`/bridge hiện hữu → attach descriptors → `createPreparedSnapData` → `encodePreparedDrawing`. Đây là phụ thuộc CAD/browser của hệ thống cũ; không đưa nó vào converter mới.
4. FE `utils/cadDrawingClient.js`: lấy preparedDrawing/version, poll/socket status, cache theo owner/version/format/revision, download artifact Blob. Đường fallback source DWG hiện tồn tại; migration phải chủ động tắt fallback CAD cũ khi native service được chọn.
5. FE `DrawingPreparedScene.mjs`: gzip, magic `CADSCN01`, JSON length little-endian, aligned metadata/buffers; format v3 có `xor-shuffle-v1`, materials/objects/appearance/snapData. Đây là ABI hiện tại, không phải glTF tiêu chuẩn.
6. FE `Loader.js`: `loadNativeDwgScene`, native appearance, descriptors, `setPreparedSnapData`, camera top. `DrawingEntityDescriptor.mjs` tạo native parameters và `native-snap-v1`; `DrawingSnapIndex.mjs` lập spatial index; `DrawingSnap.mjs` chọn candidate theo screen aperture/priority.

Không kết luận BE chỉ gọi cloud API: source hiện tại cho thấy browser preconversion và native-scene artifact. Không sao chép SDK/CAD internals; chỉ học public app contract để viết output/adapter mới. Lưu migration mapping và golden ABI fixtures bằng code/schema của dự án, không embed engine cũ.

## 7. THREEJSVIEW output contract

Profile đề xuất `threejsview-v1`: manifest JSON + bounded binary chunks/resources + fidelity report. Cần diagnostic JSON mode cho test, không serialize hàng triệu vertices thành một JSON khổng lồ. Native coordinates/metrics/snap ở float64 hoặc precision công bố; GPU positions có thể float32 sau local-origin rebasing, không làm mất WCS chính xác.

Chiều ngược thu layers/meshes/text/instances từ viewport thành `threejsview-snapshot-v1`, reconcile base native source hoặc geometry recovery, rồi dispatch sang `formatTo` trong 6 document formats. Chi tiết thu buffers/drawRange/groups/transforms, native edits và fallback policies ở [plan 19](19-viewport-input-and-format-pair-plan.md).

Manifest bắt buộc: schema/profile/build; source hash/version; units/status; model/layout/page; coordinate mapping WCS→viewer và inverse, storage/vector convention, origin; layer tables/filters/GROUP/block/XREF distinction; entities/occurrences/provenance; draw ranges/materials/bounds; text layout/glyph resources; analytic geometry; metrics; snap data/index metadata và coverage. IDs gồm source namespace + native handle + occurrence path + fragment role; không dùng handle đơn lẻ cho XREFs hoặc text/line fragments cùng INSERT.

Entity record cần geometry type, native/recovered status, source layer/effective layer, visible/frozen/locked, block instance path, localToWcs/worldToView, styles và geometry bounds. Render fragments giữ entity/occurrence/source mappings khi batching; selection/highlight/picking và GPU drawRange không làm mất identity. Editable flags rõ: có analytic native parameters khác với chỉ có rendered mesh/PDF outline. Edit/export native không được bật khi chỉ có display geometry.

Compatibility triển khai hai bước: (A) adapter `threejsview-v1` → loader path mới, giữ BE version/owner/storage/status contract; (B) nếu cần `native-scene-v3` binary-compatible transport thì chốt full ABI, viết encoder mới và đối chiếu decoder hiện tại. Không gắn label v3 lên payload mới chưa qua decoder. UserData chỉ whitelist trường cần thiết, không serialize toàn bộ scene/ancestor/CDA cyclic graph. Matrices row-major của reader phải transpose/convert rõ khi đưa vào column-major Three.js arrays; units/axis sign map không hardcode theo screenshot.

## 8. Snap data đầy đủ và chính xác

| Mode | Dữ liệu / cách tạo | Gate |
|---|---|---|
| endpoint/node | Native line/polyline/curve endpoints, POINT nodes | Không dùng tessellation sample làm endpoint |
| midpoint | LINE `(A+B)/2`; ARC angle halfway; polyline từng segment/bulge; spline half arc-length khi profile chọn | Không lấy chord midpoint cho arc; định nghĩa spline midpoint rõ |
| center/quadrant | Circle/arc/ellipse native center, axes/normal, sweep; quadrants thuộc arc extent | Nonuniform transform giữ ellipse axes; không nhận tessellated bbox như native |
| insertion | INSERT/attribute/text anchor theo occurrence | Full nested/XREF transforms, đúng hệ tọa độ |
| geometricCenter | Closed geometry centroid với method/tolerance/status | Không dùng bbox center mặc định |
| intersection/apparentIntersection | Analytic primitives + spatial index, 3D plane/projected view policy | Exact 3D khác apparent; không O(n²) toàn drawing |
| nearest/perpendicular/tangent | Query theo cursor/anchor, analytic parameter/domain | Dynamic solve, không precompute mọi cursor position |
| extension/parallel | Tracking/query context và source direction | Ràng buộc plane/view, priority/aperture rõ |

Static candidates có `id`, source/entity/occurrence/segmentId, mode, point WCS, exact/recovered/approximate, parameter, tolerance và visibility. Curve records giữ center/axis/radius/normal/start/sweep hoặc NURBS data; segments giữ topology, không chỉ flat triangles. Spatial index theo chunk/layer/bounds; dynamic snap solve dựa cursor/view/anchor, trả parameter và provenance. Invalidate/refit sau move/rotate/scale/edit/visibility và purge source version cũ.

Current `native-snap-v1` tương thích tối thiểu phải có entities `sourceId`, `handle`, `points[{point,type,id}]`, `segments[{start,end,key}]`, `circles[{center,axisX,axisZ,radiusX,radiusZ,start,sweep,key}]`. Profile mới cần mở rộng ellipse/spline/tilted and nonuniform geometry thay vì bỏ thiếu rồi gọi “đầy đủ”. Versioned adapter giữ current schema; mọi capability chưa có phải báo unsupported. PDF/DWF recovered geometry có provenance/tolerance, không claim native snapping gốc.

Screen aperture dùng CSS pixels với camera/viewport/DPR mapping, không phải fixed drawing-unit radius. Giữ ranking/visibility/excludedIds tương thích UI hiện tại, kiểm dense overlapping text/line/circle. Hover/click thật phải chứng minh candidate highlight đúng nguồn, không chỉ gọi trực tiếp select/snap function trong test.

## 9. API docs có UI

Chọn **custom OpenAPI docs offline** để tự viết, không CDN/framework UI. `/docs` có sidebar operation, request/response examples, bearer input chỉ ở memory, cURL template không chèn token thật, file upload/poll/download workflow và trạng thái runtime/draft riêng. OpenAPI runtime đúng các route hiện có; proposal conversion/THREEJSVIEW chỉ hiển thị planned và không có nút Execute hoạt động.

`/openapi.json` là spec runtime; `/openapi-proposal.json` là contract single-target dự kiến. 39 operations `contracts/openapi.json` vẫn là full-service draft lịch sử, không coi đã chạy. Swagger UI/Scalar là lựa chọn UI thay thế nếu sau này được chấp nhận dependency, không cần chúng để có tài liệu OpenAPI importable. Tests kiểm docs/spec/handler đồng nhất, không quảng cáo endpoint tương lai như hoạt động.

## 10. Backlog ưu tiên và bằng chứng

| Mốc | Công việc | Output / điều kiện đạt | Tuần kỹ sư bổ sung |
|---|---|---|---:|
| V0 | Registration PDF/SVG, issue catalog từng ROI/layer/handle | Source hashes, transform/theme/zoom chuẩn, ảnh trước sửa và expected metrics | 1–2 |
| V1 | Canonical metrics/style/identity/units | Layer totals policies, exact/numerical/unsupported; entity→fragment mapping | 2–4 |
| V2 | Text/font/layout shared | Wrap/width/weight/spacing/attachment/context; glyph/bbox/baseline tests | 6–10 |
| V3 | Curve/stroke/linetype/hatch fidelity | Analytic curves, adaptive tessellation, plot/model style distinction | 4–7 |
| V4 | THREEJSVIEW manifest/buffers và BE compatibility adapter | Load geometry/layers/text, versioned identity/matrices, no browser CAD conversion | 4–7 |
| V5 | Snap static/dynamic index và invalidation | End/mid/center/quadrant và dynamic modes có coverage/tolerance | 4–7 |
| V6 | Docs UI + runtime/proposal OpenAPI | UI hiện được bổ sung; expand theo endpoints đã implement | 1–2 |
| V7 | Live browser regression per-layer/ROI + performance | Screenshot/numeric/interaction evidence; không chỉ synthetic tests | 3–5 |

Tổng nhánh fidelity/view khoảng 25–44 tuần kỹ sư trước dự phòng; nhiều phần trùng canonical/text/API/QA trong plan 14/16, không cộng cơ học. Thứ tự phát hành: baseline → width/lineweight/text cases → view compatibility → static snap → dynamic snaps → các formats khác qua cùng layout engine. Docs UI có thể hoàn thành độc lập sớm. Không trì hoãn việc báo unsupported để chạy đua đủ key.

## 11. Điều kiện nghiệm thu và phần chưa xác nhận

Đủ 7 target keys được validate nhưng capability chỉ bật route có reader/encoder/test. Layer length/bounds và text metrics khớp policy/tolerance; “SMALL REV…” wrap đúng, các vòng/arc/linetype không biến dạng, lineweight đúng trên PDF/SVG/Three.js ở cùng mapping. Chọn text không tô cả line/khung cùng handle. Snap midpoints là native/analytic đúng sau transforms, zoom/pan và edits; dynamic modes có latency/memory budgets đo trên corpus thật.

Plan/browser tests chi tiết: [live fidelity và snap QA](18-live-fidelity-and-snap-test-plan.md), áp dụng skill [test-live-app](C:/Users/ADMIN/.codex/skills/test-live-app/SKILL.md). Browser end-to-end trên BE/FE production chưa chạy trong lượt này: chưa có URL/file ID/version/login được xác nhận cho phiên test. Các ảnh được xem là issue evidence; code inspection không thay thế full live comparison. Có thể kiểm trực tiếp docs UI local mà không cần truy cập tài khoản production.
