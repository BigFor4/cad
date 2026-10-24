# Contract mới nhất: formatForm → formatTo và export từ Three.js viewport

Bổ sung mới hơn: [plan 21 — source content/URL](21-content-and-url-source-plan.md). Cách nhận nguồn mở rộng, contract conversion vẫn dùng sourceVersionId + formatForm/formatTo, một đích/request.

Ngày 24/10/2026. Tài liệu này cập nhật plan 14/16/17/18 theo yêu cầu mới nhất. **Tên field chính xác là `formatForm` và `formatTo`**, giữ đúng cách viết người dùng yêu cầu; không tự đổi thành `formatFrom`. Mỗi request chỉ chọn một cặp nguồn/đích. Đã triển khai một phần; xem [runtime thực tế](20-conversion-runtime.md) và [checklist](IMPLEMENTATION_STATUS.md). Các profile/route trong phần thiết kế bên dưới chỉ được coi là runtime khi có trong capabilities.

Hai field nhận cùng enum: **DWG, DXF, DWF, DWFx, SVG, PDF, THREEJSVIEW**. THREEJSVIEW hiện là cả nguồn snapshot viewport và đích view package. Ma trận trở thành **7 nguồn × 6 đích khác = 42 hướng**. Chuyển cùng format chỉ nhận normalize/version/profile operation có capability riêng; không đổi extension hoặc original-copy rồi tính conversion thành công. Phạm vi “đầy đủ” là đủ hướng theo profile đã kiểm chứng, không phục hồi dữ liệu native vốn không tồn tại trong mesh/PDF.

## 1. API một cặp format

```json
{
  "sourceVersionId": "immutable-uploaded-viewport-version-id",
  "formatForm": "THREEJSVIEW",
  "formatTo": "DWG",
  "mode": "geometry",
  "targetOptions": {"version": "AC1024", "profile": "cad-2d-subset"}
}
```

Ví dụ khác: `formatForm: "PDF", formatTo: "THREEJSVIEW"`; `formatForm: "DWG", formatTo: "SVG"`; `formatForm: "SVG", formatTo: "PDF"`. Một request chỉ chạy encoder `formatTo` và trả artifact của đích đó cùng report/resources. Không có `all`, array, danh sách target hoặc batch parent/child.

`formatForm` phải khớp source version và nội dung đã validate; không tin extension hoặc string client tự nhận. File DWG/DXF/PDF/… được sniff/parser kiểm; THREEJSVIEW được nhận diện bằng manifest schema + buffers, không phải JavaScript object/code thực thi. Thiếu/sai enum/array trả 400 `INVALID_FORMAT_PAIR`, payload không khớp nguồn trả 422 `SOURCE_FORMAT_MISMATCH`, snapshot sai trả 422 `VIEW_SNAPSHOT_INVALID`, codec/profile/semantics chưa có trả 422 `UNSUPPORTED_CONVERSION`. Không tự thay định dạng đích.

Field `targetFormat` của các bản plan trước được thay bằng `formatTo`; contract mới yêu cầu `formatForm` tường minh. Chưa có production endpoint conversion cũ cần backward compatibility. Adapter raw-DWG hiện tại vẫn giữ nguyên API đang chạy. Khi implementation, reject keys legacy/duplicate/conflicting thay vì âm thầm đọc một field ưu tiên.

## 2. Ma trận mới

| Nguồn → đích | DWG | DXF | DWF | DWFx | SVG | PDF | THREEJSVIEW |
|---|---|---|---|---|---|---|---|
| DWG | Profile | Native subset | Publish | Publish | Publish/semantic | Publish | View + native metadata/snap |
| DXF | Native subset | Profile | Publish | Publish | Publish/semantic | Publish | View + native metadata/snap |
| DWF | Recovery/bundle | Recovery/bundle | Profile | Publish | Publish | Publish | View + recovered geometry |
| DWFx | Recovery/bundle | Recovery/bundle | Publish | Profile | Publish | Publish | View + recovered geometry |
| SVG | Geometry/bundle | Geometry/bundle | Publish | Publish | Profile | Publish | View + imported geometry |
| PDF | Recovery/bundle | Recovery/bundle | Publish | Publish | Publish/semantic | Profile | View + recovered geometry |
| THREEJSVIEW | Native replay hoặc geometry | Native replay hoặc geometry | Publish | Publish | Publish/semantic | Publish | Snapshot/profile |

Native replay chỉ khi có base revision được owner-authorize, hash/identity và edit history đủ, reader/writer hỗ trợ. Snapshot chỉ có meshes thì không được gắn nhãn giữ native BLOCK, XREF, text, constraints hoặc 3DSOLID. Curve recovery từ tessellation phải approximate/tolerance, không thành curve native nguyên bản. 42 routes là mục tiêu roadmap, không là runtime coverage.

## 3. Thu layer/mesh từ viewport như thế nào

Frontend collector chạy trên scene model đang mở, sau `updateMatrixWorld`, tạo **immutable export snapshot**. Freeze revision/view state theo giao dịch hoặc capture từ stable model, không snapshot giữa lúc drag/async load. Không mutate drawing để xuất; giữ undo/redo state. Source model chưa load đủ phải báo not-ready.

Thu layer table kể cả layer trống/hidden, native flags/plot/lock/style và layer IDs; phân biệt CAD layer, Three.js layer mask, `<g>`/Group, CAD GROUP, BLOCK/INSERT và XREF. `object.layers.mask` chỉ là renderer mask, không đủ làm CAD layer table. Có explicit includeHidden/includeUnloaded/export scope; locked không tự bị loại khỏi export. Nếu chỉ còn visible snapshot thì report phạm vi giới hạn, không bịa layer đã mất.

Thu các source objects/fragments cần thiết: Mesh, Line/LineSegments/LineLoop, Points, InstancedMesh và Text/sprite/annotation có descriptors. Loại grid, axes, transform gizmo, snap markers, selection highlights, handles và debug overlays theo role/provenance; không dựa vào tên `mesh_N` hoặc màu. Export selection là option explicit; mặc định không coi các object không được chọn là deleted.

Mỗi object giữ: ID/source namespace/entity handle/occurrence/role, layer/effective layer, visibility, parent/source links, matrices, unit mapping, renderOrder, geometry attributes/index/drawRange/groups, materials/style/color space, analytic geometry, text layout, native descriptor, edit-state/dirty flags, buffers/resources hashes. Typed array bounds/itemSize/stride/offset/index type và topology phải được validate. Không serialize whole Three.js scene, functions, textures/context hoặc cyclic userData/CDA.

Geometry batching phải có source primitive ranges để unbatch logic. Shared buffers được clone/read-only đúng byteOffset và drawRange; không export phần buffer không active. `geometry.groups` là material ranges, chưa chắc là layer groups. InstancedMesh giữ per-instance matrix/ID/style; parent world × instance × geometry được apply đúng một lần. Có source-to-render mapping sau compact/merge thì giữ; mất mapping phải báo recovery/ambiguous, không gán toàn batch cho handle đầu tiên.

## 4. Snapshot transport và xác thực

Profile input `threejsview-snapshot-v1`: manifest JSON + typed binary buffers/resources, đóng gói/upload theo resource manifest; server tạo immutable sourceVersionId như file sources. Đề xuất upload qua documents API với `formatForm=THREEJSVIEW`, sau đó conversion dùng sourceVersionId. Không POST arbitrary filesystem paths, remote URLs hoặc executable object graph. Blob/ZIP/container là transport được validate, không phải format family mới.

Manifest chứa schema/profile, source/base revision hash, snapshot version, owner-bound resource IDs, units/status, viewer axes and inverse WCS mapping, origin rebasing, layer table, entities/occurrences/materials/text/analytic geometry, buffer descriptors/hashes, scope/visibility, edit journal và precision/coverage. GPU float32 coords không thay native float64 nếu có; `matrixWorld` sau origin rebasing phải có phép nghịch đảo và provenance để phục hồi model coordinates.

Server kiểm source/version/resource ownership, manifest limits/hash, matrix finite/invertible khi cần, out-of-bounds/NaN/Infinity, topology/index constraints, resource paths/ZIP quotas, unsupported shaders/fonts và native refs. Không tin `unchanged=true`, handle hoặc original source hash do client tự khai nếu chưa đối chiếu với base revision server đã có. Snap index là derived data; kiểm/rebuild theo geometry revision, không dùng snap metadata để ghi đè geometry.

## 5. Hai đường export native và recovery

**Native-preserving path:** base CAD source được authorize, có canonical native graph; reconcile unchanged entities, transform/edit operations/new/deleted objects theo journal được validate. Giữ handles/ownership/group/block/XREF semantics khi serializer chứng minh được. Visibility hoặc object không render không mặc định nghĩa là deletion. Mọi native unsupported/ambiguous edit phải block strict; không dùng copy bytes chưa hiểu rồi relocate.

**Geometry-recovery path:** không có base source hoặc chỉ có meshes. Phân loại line/curve/planar fill/text outline/3D mesh; giữ thông tin còn có thật, đặt provenance `viewport-geometry-recovery`. Missing units cần input/calibration. Report các native semantics không thể phục hồi; strict native phải fail khi yêu cầu những nghĩa đó.

Planar triangles: adjacency/boundary loops trong từng source/style/plane, weld tolerance công bố, giữ holes/winding và split color/material/clip boundaries. Không union cả layer hoặc loại mọi interior edge nếu đó là genuine visible linework. Filled ribbon không được tự suy thành centerline/width duy nhất nếu mơ hồ. Triangulated glyphs giữ holes, no diagonal wireframes; không nhận chữ từ bbox rồi xuất native TEXT giả.

Curve có descriptor analytic giữ LINE/ARC/ELLIPSE/SPLINE/bulges và transforms; chỉ tessellated mesh thì fitting optional có residual/tolerance/quality. Text có source strings/font/layout giữ runs/width/weight/line spacing; chỉ có glyph triangles thì export outlines và báo mất searchable/editable text. Sprite bitmap giữ image nếu profile cho, không âm thầm OCR. Native dimension/leader/hatch associations chỉ giữ khi source graph còn và edit hợp lệ.

3D mesh giữ triangles/coordinates/normals/materials ở profile hỗ trợ; không gọi nó ACIS solid. DWG/DXF 3D mesh/3DFACE serializers là capability riêng. Nếu đích SVG/PDF/DWF/DWFx 2D phải có camera/projection, clipping/occlusion/scale/page; không tự flatten Z=0. Target cần solid/native semantics mà snapshot không có phải trả issue, không giả đầy đủ CAD.

## 6. Chuyển sang từng đích

- DWG/DXF: choose target version, reconcile native graph hoặc sinh imported entities/faces/curves/text hợp lệ theo profile; layers/styles/units/handles và editability rõ, OPEN/AUDIT/readback độc lập.
- DWF/DWFx: viewport/sheet scene publish theo scale/plot policy; map layer/optional content/resource/markup, font và stroke behavior; giữ đúng sheet count, không gắn source renderer layers thành native layers tùy tiện.
- SVG/PDF vector: shared text/path/stroke engine, preserve clipping/draw order, projected geometry và vector glyphs; rasterize chỉ khi policy explicit. Output đúng key, không đi qua screenshot hoặc dùng browser print làm production encoder.
- THREEJSVIEW cùng family: validate/repack/profile upgrade hoặc snapshot normalized operation riêng. Không reuse cache stale sau edit; không coi original-copy là conversion.

## 7. Những gì đang có ở FE cần adapter mới

Source hiện tại có `collectVisibleSceneEntities`, `appendPlanarMesh`, `appendSourceMesh`, `rebuildModelSpaceFromScene`, `createSyncedDwg` trong `utils/odaDwgDatabaseBridge.js`, cùng native descriptors và prepared scene/snap contracts. Đã xem source chỉ để nhận diện interface và những vấn đề cần test (drawRange/material boundaries/native unchanged preservation), không sao chép CAD SDK implementation hoặc chạy pipeline đó trong engine mới.

Adapter FE mới thu snapshot từ model/source mapping trước hoặc sau batching có provenance, BE giữ user/version/storage/status contract và gọi native service bằng format pair. Cần version negotiation cho old `native-scene-v3` và snapshot/profile mới; không đổi label khiến loader cũ hiểu sai buffer. Undo/redo/edit snapshot phải gắn source revision, resource hashes và geometry revision.

## 8. Backlog và nghiệm thu bổ sung

| ID | Task | Gate | Tuần kỹ sư |
|---|---|---|---:|
| X0 | Chốt format pair + snapshot schemas/provenance | 7 enum keys ở cả hai field, 42 routes, one encoder/request | 1–2 |
| X1 | FE collector/selection/layers/resources | Mesh/line/text/instance scope đầy đủ, overlays excluded, immutable capture | 2–4 |
| X2 | Unbatch/transforms/native edit reconcile | Source ranges/identity/axis/units đúng, handles validated theo base revision | 3–5 |
| X3 | Geometry recovery planar/curves/text/mesh | Boundary holes/materials, explicit approximation/editability report | 4–7 |
| X4 | Nối 6 document encoders + preflight | formatTo đúng, profile/coverage đầy đủ trước publish | 2–4 |
| X5 | Live viewport → file → reload tests | Geometry/styles/layer totals/text/snap/identity trước-sau, independent readback | 3–5 |

Nhánh bổ sung 15–27 tuần kỹ sư trước dự phòng, trùng một phần V4/V5/F2/F10 và không bao gồm việc tự viết lại tất cả serializers hay full ACIS solver. Estimate phải hợp nhất sau schema spike, không cộng máy móc với plan cũ. Chính sách thiếu descriptor cần explicit recovery, không dùng engine ngoài để đạt tiến độ.

Test thêm: indexed/non-indexed/interleaved buffers, partial drawRange, mesh groups/materials, shared buffers, negative/nonuniform/mirrored transforms, rebased origin lớn, InstancedMesh, clipped/hidden/empty layers, glyph holes, ribbon width, native curve vs tessellation, line loops/degenerate triangles, deleted vs hidden entities, forged handles/hash, stale edit journal và roundtrip all six output keys. Kiểm bằng click/drag/edit thật rồi snapshot, không chỉ test JSON synthetic.

Output identity/meters/geometry phải tương đương policy đã chọn; recovery reports giải thích loss. Rerender/reimport SVG/PDF/Three.js ở cùng mapping; DWG/DXF qua independent CAD và DWF/DWFx viewer. Test snap midpoint/center/endpoint sau import và sau edits; display tessellation không tạo điểm native giả. [Plan live QA](18-live-fidelity-and-snap-test-plan.md) áp dụng cả reverse viewport.

Docs UI `/docs` và OpenAPI proposal phải dùng đúng **formatForm/formatTo**, hiển thị cả 7 keys ở nguồn và đích, planned badges, ví dụ THREEJSVIEW→DWG và PDF→THREEJSVIEW. Runtime reader đang có không tự nhận các route mới; xem [service hiện tại](13-running-service.md). Đây là plan, chưa sửa mesh exporter/converter trong lượt này.
