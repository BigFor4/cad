# Toàn bộ backlog chưa hoàn tất

> Cập nhật sau thực thi: xem [README trạng thái](README.md) và [báo cáo + bằng chứng](finish/implementation.md). Phần bên dưới giữ audit/thiết kế/gate ban đầu; không phải mọi mục đã được đóng.


Đây là danh sách hiện hành của phần chưa xong, tổng hợp từ plan 01–25 và F19/F20. Các đầu việc D00–D09 nằm trong [plan yêu cầu mới](02-new-requests.md), không được triển khai trùng dưới ID B. Phần đã làm chỉ được tái sử dụng trong phạm vi đã kiểm chứng.

## B01 — Fidelity ECS, font, ký hiệu và layer semantics — partial/recheck

Nguồn: plan 22 L00–L05, plan 24, plan 17 V0–V3; W04/W05/W12. D00/D04/D06/D08/D09 xử lý lỗi mới liên quan, nhưng chưa đóng toàn bộ nhóm này.

- Hoàn thành registration cùng source/layout/ROI; font/assets/hash, width factor, tracking, alignment, rotation/extrusion/annotation scale. Kiểm TEXT Aligned/Fit/Middle/Bottom, mirroring/oblique và spacing thật.
- Text nâng cao: SHX/bigfont, substitution có báo cáo, stacked text, columns, paragraph formatting, underline/overline, background mask và Unicode/shaping theo profile. Không dùng một mẫu Arial ba dòng chứng minh mọi font.
- LTYPE: BYLAYER/BYBLOCK, dash/gap/dot/scale/phase/PLINEGEN, complex text/shape và model/paper/viewport scale. Hatch: clipping/islands/holes, pattern, OCS/mirror/nonuniform và curved boundaries, gradient nếu được hỗ trợ.
- Leader/dimension/MULTILEADER: styles, arrowhead/anonymous blocks, text, missing primitives và semantic edit; cached proxy hiển thị không phải native replay.
- Native CAD GROUP, layer filter/group, BLOCK definitions/instances và XREF giữ đúng quan hệ riêng; overlap, visibility overrides và stable identity. Không dựng nhóm native từ màu hoặc layer name.
- Gate: catalog ROI/handle có overlay/numeric evidence, click/visibility/snap/edit/export/reload thật; unsupported được báo per entity/feature.

## B02 — Canonical model, metrics và provenance — partial

Nguồn: plan 02/04, 14 F2, 17 V1, 19 X0/X2/X3; W05/W06.

- Version schema, namespace IDs, base source/revision/hash và entity → render fragment → selection/edit mapping; resources/sheets/display/native tách rõ, migration packet có giới hạn.
- Units/calibration, OCS/WCS, negative normals, nested/nonuniform/mirrored INSERT, layouts/viewports/XREF và đúng count definition/occurrence; area/length/error budget, visibility/plot policy và unsupported totals.
- Không đưa tổng incomplete thành số “đầy đủ”; native unknown retention không được mô tả là có thể reserialize an toàn.
- Gate: fixtures độc lập cho biến đổi/units/measurements/identity, native + display + metrics không đếm trùng; invalid/stale metadata bị chặn.

## B03 — Viewport collector và semantic edits — partial

Nguồn: N01/N05, plan 07, 19 X1–X5, 17 V4; W09/W14.

- Material groups/drawRange, indexed/unindexed meshes, InstancedMesh, parent visibility, multi-fragment entity, batch unmerge, geometry recovery và resources. Hiện một số kiểu bị reject: giữ reject tới khi có coverage.
- Reconcile native edits với geometry thực: base revision, add/delete/move/rotate/scale/style/text; reject topology/semantic edits không bảo toàn được, không replay metadata stale.
- SVG enriched metadata, IDs/hash, defs/use, external SVG geometry mode và semantic whitelist; xử lý mất metadata, clip/CSS/nested transforms rõ ràng.
- Migration dữ liệu local cũ/owner mapping và phạm vi repo cũ chưa kiểm; không tự xóa fallback/tài liệu hoặc sửa dữ liệu chưa được xác định owner.
- Gate: independent readback và source-to-export diff của các edits hỗ trợ; không chỉ self-reader/writer agreement.

## B04 — Dynamic snap và selection đầy đủ — partial

Nguồn: N04, plan 17 V5, 18; W06/W14.

- Nearest/intersection/apparent/perpendicular/tangent, extensions/tracking, parameter midpoint so với half-arclength, screen aperture/priority/visibility và 3D policy.
- BVH/invalidation sau edit, undo, visibility, layer override, tiled unload/reload; helper/tessellation display-only không sinh hàng triệu false snap.
- Viền chọn glyph không bbox ở mọi font/profile; selection identity qua INSERT và fragment; Properties không lấy màu highlight làm nguồn.
- Gate: click/mouse thật trên dữ liệu thật, không chứng minh picker bằng `editor.select`; đo timing/memory và các mode chưa hỗ trợ phải hiện đúng khả năng.

## B05 — PDF codec và writer đầy đủ hơn — partial

Nguồn: N07, plan 16 P0–P10, 14/19; D02/D03/D04/D09 là các task ưu tiên.

- Xref/object streams/hybrid/incremental revisions, bounded filters/predictors và resource resolution; pages/page inheritance, boxes/rotation/units và resource quotas.
- Form XObject, graphics state, clipping, text/glyph/Unicode/CID/fonts, OCG/OCMD/nested marked content và visibility; không nhầm layer inventory với layer có geometry.
- Transparency/ExtGState/images/patterns/shading/blends trong từng subset có báo cáo. PDF → CAD recovery giữ provenance, không nhận diện text/curve giả khi dữ liệu chỉ là outline/image.
- Writer đa trang/vector/fonts/OCG/plot policy, bounds và lineweight; independent renderer so sánh cùng sheet. Nền trắng, khoảng trống và chữ/điểm đen cũ phải có regression.
- Gate theo profile/page/operator, không hứa universal PDF; encrypted/unsupported trả lỗi rõ. Các hướng PDF trong ma trận chỉ bật khi codec thực sự đáp ứng profile.

## B06 — DXF và SVG codecs — partial

Nguồn: N06, plan 05, 14 F3–F5, 19 X3/X4; D04/D09 có phần dùng chung.

- DXF ASCII: BLOCK/INSERT/ATTRIB, tables/styles/codepages, layouts/OCS, native curve/text/hatch/dimension/style coverage; independent OPEN/AUDIT. Binary DXF vẫn cần codec riêng.
- SVG: full subset style/transform/use/clip/CSS/paint, text/font, metadata/provenance; SVGZ nếu bật phải có giới hạn giải nén; reject external resources chưa được phép.
- Preserve/export curve và stroke semantics thay vì flatten tất cả; semantic SVG ↔ native changes chỉ theo whitelist đã kiểm chứng.
- Gate: golden fixtures, roundtrip có readback độc lập, omission theo feature và units/tolerance rõ ràng.

## B07 — DWF/DWFx — partial / chưa codec tương ứng

Nguồn: N08, plan 14 F6–F9, 25.

- DWF6/W2D hai trang đã có **display subset**, không mở lại từ đầu. Còn resource/page transforms, indexed palette chính xác, line/font traits, clip, markup, compression/opcodes chưa có và plot semantics.
- Writer DWF/W2D multi-sheet, resources/fonts/markup và independent viewer/readback chưa triển khai.
- DWFx OPC/XPS relationships/FixedDocument/FixedPage, paths/glyphs/brushes/clip/resources reader/writer chưa triển khai; storage/download nguyên bản không phải decoder.
- Gate: đủ profile riêng theo nguồn/đích, path/ZIP/expansion limits, independent validation. Không dùng thumbnail thay geometry hoặc đổi đuôi ZIP/SVG thành DWF.

## B08 — DWG versions, entity coverage và native writer — partial / chưa writer

Nguồn: N09/N10, plan 03/12/14 F1/F10, 24; W02–W05/W08/W10–W12.

- READABLE hiện AC1021/AC1024/AC1032 subset. AC1027, AC1018, AC1015, AC1012/AC1014 và AC1002/03/04/06/09 cần container/framing/records/version-specific fixtures và integrity riêng. Không đổi whitelist/header để giả support.
- Bổ sung entity families quan trọng theo unsupported inventory (Vinmec có REGION/SPLINE/HATCH và các kiểu khác); XDATA/XRECORD/dictionaries, layouts/plot/viewports/XREF và codepage/resources.
- Writer DWG **sau chỉnh sửa vẫn chưa có**: chọn target version, encode objects/owners/handles/sections/pages/CRC và fields/opaque-data policy đã hiểu; preflight per entity, reject preservation chưa chứng minh.
- DWG source download giữ nguyên bytes đã có, không được coi là export bản chỉnh sửa. Strict-native tiếp tục bị chặn tới khi có gate độc lập.
- Gate: source immutable, malformed/fuzz/budget checks và independent AutoCAD OPEN/AUDIT/readback từng version/profile. Bộ 31 mẫu không đại diện mọi DWG.

## B09 — ACIS/3D và large-file fidelity — partial

Nguồn: plan 23/25, F20; B08/D04/D07/D09 dùng chung một phần.

- SAB v2 edge/isocurve display đã có, còn BRep surfaces/tessellation, body transforms, spline/trimmed surfaces, semantics/editing và unsupported solids/proxies/AEC/Civil.
- Tiled display giữ layer/instance IDs và tải có giới hạn; còn full native coverage, XREF resources, style/linetype/font/geometry consistency giữa overview và tile, boundary/picking/visibility và unloaded metadata.
- Large display đang read-only; editor/export không được xuất viewport thiếu tile như toàn bộ bản vẽ. Muốn export lớn phải dùng toàn bộ nguồn/canonical pipeline có bounds/coverage rõ, không mở khóa bằng cách bỏ guard.
- Gate: performance trên Vinmec và fixture lớn khác, bounded RAM/GPU/packet/fonts, cancellation/unload, independent shape comparison. Không suy từ wireframe thấy được sang BRep đúng.

## B10 — URL ingestion — chưa runtime, còn U01–U06

Nguồn: plan 21, F10/U00 đã là mốc **thiết kế**.

- U01 shared content/URL staging/hash/validation/atomic publish; U02 downloader HTTPS với URL/DNS/peer/redirect checks, size/time limits và redaction.
- U03 async import job/state/phase/sourceVersionId/auth/slots/restart cleanup; U04 dùng đúng pipeline formatForm → formatTo đang hỗ trợ.
- U05 chỉ bật route/OpenAPI/docs Execute sau khi runtime chạy; U06 cùng bytes qua content/URL cho cùng source hash/geometry/metrics và regression malformed/network.
- Presigned upload/download MinIO không thay cho URL importer. Không mở quyền truy cập tùy ý network/server path vì nhận URL.

## B11 — API/worker/storage hardening và operational gaps — partial

Nguồn: W13/W15, plan 06/13/14 F11, 19 X4, 21; D01 ưu tiên realtime.

- Rà route runtime so với proposal/canonical schemas, API error/status, profiling/coverage và compatibility; không coi 42 routes/enum là 42 codecs đã có.
- Resource upload/font/XREF binding, quota/concurrency, owner access, cancel/retry semantics và worker recovery có test đúng scope; lease mất quyền thì không publish artifacts stale.
- Rebuild giữ active-only/explicit version settings, invalidates derived exports, không đổi source hash; atomic consistency metadata/tiles/report trong cùng prefix, cleanup obsolete artifacts nếu số tile thay đổi.
- Signed URL refresh/expiry/deletion access, upload staging orphan, event journal retention nếu có, restart/reconciliation và lỗi Mongo/MinIO; account tests cũ không tự đóng các case mới.
- Vận hành README/env/Docker/proxy/socket, health vs readiness, rollback và diagnostic logs không lộ credentials. Backend DB giữ record nhỏ/key, không đẩy geometry/artifacts lớn vào Mongo.

## B12 — Independent QA, corpus, malformed input và release gates — partial

Nguồn: W00/W15, plan 08/18, 14 F0/F12, 16 P10, 17 V7, 19 X5.

- Manifest source SHA/rights/version/layout/fonts/resources, ground truth numeric/visual và canonical IDs. Giữ audit lịch sử, thêm report mới, không ghi đè thất bại thành pass mà bỏ retest provenance.
- Tests per feature/version/profile/pair, independent rendering/CAD readback, screenshots cùng ROI và numeric error thresholds sau khi xác định units.
- Fuzz/mutation/truncation/compression/reference cycles/input limits, performance/timeout/memory/GPU, cancellation/restart/rollback; source immutability và ownership xuyên pipeline.
- Selection/snap/edit/undo/export/reload thực tế. UI/auth suite pass hoặc 31/31 artifact success không thay thế geometry/plot-fidelity gates.
- Gate release có coverage/fidelity report, known omissions, runbook và rollback thực sự thử; chỉ claim đúng profile đã kiểm.

## B13 — Đồng bộ tài liệu, capability, locale và lịch sử plan — partial

Nguồn: plan 06, 17 V6, F15/F19 và tất cả plan có route/profile đề xuất.

- Docs runtime/proposal tách rõ, 9 locale cho mọi label/message/options/events mới; README hướng dẫn chạy API/worker/FE/proxy/socket và kiểm tra environment.
- Danh sách định dạng/số hướng/trạng thái phải theo codec thật, không theo enum hoặc báo cáo cũ. Worker/image build và yêu cầu font/resources phải được mô tả đúng.
- Mỗi task đóng có scope/test/evidence/giới hạn, liên kết vào finish và backlog ngày tương ứng. Các việc mới ngoài scope trong ngày được ghi vào backlog, không tự chạy theo ghi chú lịch sử.

## Ánh xạ để không bỏ sót plan cũ

| Nguồn | Nơi theo dõi phần mở |
|---|---|
| 01 W00–W15 / 02 architecture / 03 engine | B02/B03/B08/B11/B12; milestone cũ không phải thời hạn ngày 27 |
| 04 model / 05 SVG / 06 API / 07 migration / 08 QA / 09 decisions | B01–B06, B08, B11–B13; cập nhật decision log khi có lựa chọn mới |
| 12 version roadmap / 13 service | B08/B11/B12 |
| 14 F0–F12 | B02/B05–B13; F1/F6/F7 có subset đã làm, không đánh dấu full |
| 16 P0–P10 | D02/D03/D04/D09, B05/B12 |
| 17 V0–V7 / 18 live QA | D00/D04/D06/D08/D09, B01–B04/B12/B13 |
| 19 X0–X5 | B02/B03/B05–B08/B11/B12 |
| 21 U01–U06 | B10 |
| 22 L00–L05 | D00/D04/D06/D08/D09, B01/B12 |
| 23 version/export/corpus | Lifecycle đã có; D01/B11 regression, B07–B09 fidelity/writers còn mở |
| 24 text/layers/DWG | D06–D08, B01/B08/B12 |
| 25 DWF/ACIS/tiled display | B07/B09/B12; 31/31 đã có display subset |
| N01–N10 trong checklist cũ | B03, B01, B01, B04, B03, B06, B05, B07, B08, B08/B12 theo thứ tự |

Không có hạng mục B nào được đánh dấu done chỉ bởi việc có tên trong bảng này. Nếu phát hiện gate nguồn chưa có trong ánh xạ, bổ sung tại đây và ghi quyết định, không bỏ qua vì plan ngày đã có.
