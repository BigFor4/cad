# Hợp đồng API dự kiến

`contracts/openapi.json` là OpenAPI 3.1 draft v0.1, không phải server đã hoạt động. API service nội bộ đặt tên `/v1`; facade app vẫn giữ `/api/cad-drawings` như tài liệu migration. Capability runtime phải phản ánh implementation thật, không lấy feature có trong draft làm feature đã hỗ trợ.

Cập nhật: đã có [HTTP adapter reader](13-running-service.md) với upload raw bytes, job polling và artifact download. Adapter chưa triển khai đầy đủ bảng operations bên dưới và không dùng canonical response của draft. Xem tài liệu adapter để BE gọi đúng contract đang chạy.

## Danh mục operation

Mọi `.../versions/{versionId}` chỉ nguồn bất biến; query và job không tự chuyển sang activeVersion mới giữa chừng.

| Method/path | Mục đích | Kết quả chính |
|---|---|---|
| GET `/healthz`, GET `/readyz` | Liveness, readiness core/storage/job | 200, readiness 503 khi chưa dùng được |
| GET `/v1/capabilities` | Ma trận version/entity/operation/SVG subset/limits | Coverage thật theo build, không lời hứa chung |
| GET, POST `/v1/drawings` | List owner-scoped; upload DWG mới | Cursor list; POST 202 + drawing/version/job |
| GET, DELETE `/v1/drawings/{drawingId}` | Metadata và soft-delete workflow | Drawing; 204 khi accepted deletion đã journal |
| GET, POST `/v1/drawings/{drawingId}/versions` | Lịch sử; upload DWG version mới | List; 202 + immutable version/job |
| GET `/v1/drawings/{drawingId}/versions/{versionId}` | Metadata/hash/state/unit/completeness | Version manifest |
| POST `.../analyses` | Reprocess source theo engine/options mới | 202 job, không ghi đè source |
| GET `.../model` | Download canonical model | JSON stream + ETag |
| GET `.../layers`, GET `.../layers/{layerId}` | Layer table đủ kể cả trống + flags/styles | Cursor list / Layer |
| GET `.../layer-collections` | Native layer group/property filters, derived UI groups | Kind/membership/filter expression/support |
| GET `.../groups`, GET `.../groups/{groupId}` | Native CAD GROUP và members | Cursor list / NativeGroup |
| GET `.../blocks`, GET `.../blocks/{blockId}` | Block definitions và entity references | List / definition |
| GET `.../occurrences` | INSERT/array/nested occurrence paths/transforms | Cursor list |
| GET `.../xrefs`, GET `.../layouts` | Dependency graph, layout/viewport models | Cursor list |
| GET `.../entities`, GET `.../entities/{entityId}` | Native geometry/properties/style/support | Cursor list / Entity |
| POST `.../entities/query` | Lọc theo layer/group/block/layout/type/bbox | Cursor list + completeness |
| POST `.../metrics` | Đo từng entity hoặc aggregate theo policy | Result + units/method/error/complete |
| POST `.../changes/validate` | Dry-run change set và preservation assessment | 202 job + fidelity report |
| POST `.../changes` | Apply whitelist edit, tạo revision mới | 202 version/job, If-Match bắt buộc |
| POST `.../exports` | Xuất SVG/DWG/model JSON/bundle | 202 job; artifacts/report sau khi xong |
| POST `.../validations` | Structural/semantic checks cho source version | 202 validation job/report |
| POST `/v1/imports/svg` | Nhập SVG/bundle semantic hoặc geometry | 202 drawing/version/job |
| GET `/v1/jobs`, GET `/v1/jobs/{jobId}` | List/status/progress/results/retryable | Cursor list / Job |
| POST `/v1/jobs/{jobId}/cancel` | Hủy idempotent | 202 job trạng thái cancellation |
| POST `/v1/jobs/{jobId}/retry` | Retry hữu hạn khi đủ điều kiện | 202 job attempt, lỗi format không retry |
| GET `/v1/jobs/{jobId}/events` | SSE tiến độ optional, reconnect Last-Event-ID | event stream, polling luôn có |
| GET `/v1/artifacts/{artifactId}` | Metadata/hash/mime/size/owner/version | Artifact |
| GET `/v1/artifacts/{artifactId}/content` | Stream DWG/SVG/JSON/ZIP | Bytes, ETag, Content-Disposition |
| GET `/v1/reports/{reportId}` | Báo cáo loss/unsupported/invariants | Fidelity report |

Không có API truy cập server filesystem path tùy ý. XREF/font/image đính kèm qua bundle local đã validate hoặc file source đã owner-authorize, không fetch URL từ client.

## Quy ước identity, auth và version

- ID server cấp, opaque strings. DWG handle là hex string riêng, không dùng làm global drawing ID.
- Facade xác thực owner; service nội bộ kiểm bearer/HMAC theo protocol được chốt W13 và trusted owner context. OpenAPI dùng bearer placeholder, không mô tả auth production đã xong.
- Tất cả read/job/artifact/report phải kiểm tenant/owner. Không cho client tự nhận owner chỉ bằng body/header không được ký.
- Version là immutable. `If-Match` là ETag model/source version yêu cầu khi apply changes; thiếu trả 428, stale trả 412. `baseVersionId` và source hash đối chiếu lại khi worker publish.
- Mutation có `Idempotency-Key`, scope owner + route + request body digest. Khóa lặp cùng payload trả cùng result; payload khác trả 409. Key/response persistence có TTL công bố.
- Upload mới trả 202 có IDs và job; chưa hoàn thành parse. Invalid magic có thể trả lỗi sớm; unsupported objects phát hiện sâu là failed/partial job tùy operation.
- Query khi artifact chưa sẵn trả 409 `MODEL_NOT_READY` + job link; không gọi browser hoặc cloud làm fallback.

## Paging/filter và style

List trả `{items,nextCursor,complete}`. Cursor gắn version/filter/sort/build và có giới hạn pageSize 1–1000; không nhận offset vô hạn. Query bbox cần coordinateSpace/projection, group filter chỉ native GROUP trừ khi client nêu collection kind.

Layer endpoint trả declared properties + source; entity/occurrence có effective style/layer riêng. Empty layer vẫn xuất hiện trong table. Không gộp GROUP/BLOCK/layer-filter vào một endpoint không phân loại.

## Export request

Các trường chính:

```json
{
  "format": "dwg",
  "targetDwgVersion": "AC1015",
  "fidelityPolicy": "strict",
  "layoutId": "model-space",
  "includeHidden": true
}
```

`format=svg` cần lựa chọn `svgMode=semantic|presentation`. Semantic export phải trả bundle/sidecar mapping hoặc metadata nhúng đủ và liên kết revision server; một SVG trình bày riêng không được gắn nhãn đủ CAD. `format=bundle` chứa original/model/SVG/manifest/resources phù hợp quyền truy cập.

`fidelityPolicy=allow-loss` chỉ dùng khi operation cho phép, có danh sách `acknowledgedIssueCodes` do client chấp nhận. Không thể dùng policy này để bỏ qua integrity/container lỗi; file DWG output vẫn phải hợp lệ. Export strict có unknown serializer fail với report. Nếu output no-op original-copy thì ghi rõ method, không giả là native writer.

`targetDwgVersion` bắt buộc cho DWG output có viết lại; cùng family cũng cần support row. Không tự downconvert. Cross-version preservation được báo riêng với metadata/property có thể mất.

## SVG import request

Multipart gồm `file` (SVG hoặc bundle ZIP), `inputKind` và các trường `mode`, `drawingId`, `baseVersionId`, `sourceSha256`, `unit`, `scale`, `fidelityPolicy`. Baseline `mode=semantic` luôn bắt buộc drawing/version nguồn đã tồn tại trên server, kể cả bundle chứa bản gốc; server kiểm tra hash và quyền trên revision đó. Bootstrap drawing từ bundle chưa có source liên kết là phần mở rộng ngoài baseline. `mode=geometry` cần unit/scale xác định; không tự đoán từ hình vẽ. Canonical provenance của SVG geometry có `origin=svg-geometry-import`, `sourceDwgVersion=null`; `sourceSha256` là hash input tương ứng origin, không giả thành hash DWG.

Metadata/file IDs là dữ liệu không tin cậy. Kiểm schema/hash, map geometry changes, phát hiện IDs bị xóa/duplicate/use recursion, stale sidecar và unsupported edits. Xóa một SVG element không mặc định có nghĩa delete native entity; cần explicit change operation hoặc editor contract xác định, tránh mất object bị hidden/filter.

## Metrics request

Chọn entities hoặc filter, `metrics=[length3d,projectedLength,area]`, counting/space/projection, layer attribution, visibility/XREF/dedup policy. Mỗi metric có status `exact|numerical|unsupported|undefined`, error/tolerance và units. `exact` là analytic floating point. Aggregate trả số đã đo và số thiếu; unsupported `null`, không 0.

## Job contract

`queued/running/succeeded/failed/cancelled`; progress có stage, processed/total nếu biết, không bịa phần trăm khi không có total. Result chứa drawingId/versionId/artifactIds/reportId. Report luôn có với conversion/validation/export thành công và với failed job khi xác định được issue; server không hứa báo cáo nếu input chưa nhận được do lỗi transport.

`succeeded` nghĩa operation kết thúc đúng policy; có thể report partial cho read/preview. Strict modified DWG write chỉ succeeded nếu điều kiện preservation đạt. Cancel/retry không cho sửa policy/body của job cũ; options khác tạo operation mới.

## Error contract

HTTP lỗi trả `{error:{code,message,retryable,details,requestId,reportId?}}`. Các mã draft:

| Nhóm | Code điển hình | Retry |
|---|---|---|
| Input/format | INVALID_DWG, UNSUPPORTED_DWG_VERSION, CRC_MISMATCH, DECOMPRESSION_LIMIT | Không |
| Coverage/write | UNSUPPORTED_ENTITY, UNSAFE_OPAQUE_PRESERVATION, STRICT_EXPORT_BLOCKED | Không khi chưa đổi capability/input |
| SVG | SEMANTIC_METADATA_MISSING, SOURCE_HASH_MISMATCH, ENTITY_MAPPING_AMBIGUOUS, UNSUPPORTED_EDIT, UNSUPPORTED_SVG_FEATURE | Không |
| Resources | MISSING_XREF, FONT_UNAVAILABLE, INPUT_LIMIT_EXCEEDED, UNIT_REQUIRED | Không hoặc sau bổ sung tài nguyên |
| Lifecycle | MODEL_NOT_READY, VERSION_CONFLICT, INVALID_JOB_STATE, NOT_FOUND | Theo trạng thái |
| Worker/I/O | ENGINE_UNAVAILABLE, WORKER_CRASH, JOB_TIMEOUT, STORAGE_UNAVAILABLE | Có điều kiện, giới hạn attempts |

HTTP dự kiến: 400 syntax, 401/403 auth, 404 owner-scoped not found, 409 state/idempotency, 412/428 version precondition, 413 size, 415 media, 422 unsupported input semantics, 429 quota, 500 internal, 503 unavailable. Native failure xuất hiện sau enqueue nằm trong job `error` cùng report, không thể đổi HTTP 202 trước đó.

## Phần contract cần hoàn thiện khi implementation

OpenAPI draft có request/response typed cho phần chính; các properties native phức tạp và danh sách types chưa phủ hết. Cần bổ sung schema entity/property khi codec ra đời, không dùng object tùy ý để né validation. SSE, range download và production auth/load là gate riêng, không được coi đã có chỉ vì route được liệt kê.
