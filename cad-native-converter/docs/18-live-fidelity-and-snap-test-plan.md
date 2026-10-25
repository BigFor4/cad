# Test live browser: PDF ↔ SVG ↔ THREEJSVIEW theo layer

Ngày 24/10/2026. Workflow dùng skill `test-live-app` tại `C:/Users/ADMIN/.codex/skills/test-live-app/SKILL.md` và reference `references/oda-viewer.md`. Đây là kế hoạch QA; chưa có bằng chứng tất cả case đã chạy hoặc fidelity đã đạt. Scope sản phẩm ở [plan 17](17-fidelity-threejsview-and-api-plan.md).

## 1. Setup và bằng chứng bắt buộc

Ghi exact URL/hostname, file ID/version, owner scope được phép, engine build, source hashes, formatTo/profile, units, page/layout, font/resource hashes, browser version/OS, viewport CSS pixels và DPR. Không dùng `localhost` thay `127.0.0.1` khi session khác nhau. Không đọc Chrome profile để lấy token, không lưu token/credential trong trace/log/screenshot/fixture.

Mở đúng dữ liệu thật: PDF `ECS_Symbols_&_Layers-init.pdf`, SVG artifact job `3947debc8d5e4f9cba023e0d66d9aa84`, và native drawing revision tương ứng nếu đã xác minh. Không tự dùng artifact từ job mới để claim artifact cũ đã sửa. Cache key/source hash/build và view data phải khớp; hard reload sau fix, không chỉ HMR.

Giữ browser được cung cấp nếu truy cập đúng phiên; fallback skill helper Node 22+/Playwright từ frontend repo đang có dependency, profile kiểm thử riêng. Native/converter production không dùng Playwright hoặc PDF/CAD oracle; đây là QA. Chỉ khởi một session, wait readiness theo geometry/font/index load completion, không chỉ canvas/title xuất hiện. Chưa có URL/session thì ghi pending, không tự nhận đã test production.

## 2. Chuẩn hóa so sánh

Xác minh revision/projection trước. Dùng ít nhất ba control points không thẳng hàng hoặc trusted model→paper matrix để register, không fit riêng từng layer vì sẽ che translation/scale lỗi. Khóa camera, rotation, viewport, DPR, page crop và font readiness. Có hai pass: geometry/registration với normalized theme; presentation đúng plot/background/color policy. Pixel differences do dark/white theme, antialiasing không tự thành geometry errors.

Export layer masks/visibility từ OCG và CAD layer source mappings; không ghép chỉ theo tên khi trùng ở XREF. 73 PDF OCG khác 78 DWG layers không tự coi là missing 5. Layer không publish/empty/hidden phải có explanation. Text đã outline trong PDF chỉ có thể so ink shapes/positions và metadata khác khi có oracle, không dùng OCR đoán string làm golden.

Lưu before/after/overlay/diff/metrics trong `out/live-qa/{build}/{caseId}/`; artifacts source immutable. Golden chỉ promote sau review, không overwrite để làm test xanh. JSON evidence whitelist fields nhỏ: layer/entity/handle/sourceId/occurrence/matrix/bounds/type/text metrics/snap mode; không serialize cả Vue/editor/scene/CDA/userData graph.

## 3. Ma trận case từ ảnh người dùng

| Case | Vùng/dữ liệu | Hành động thật | Kiểm tra |
|---|---|---|---|
| FID-01 | DISTRIBUTION AND AUX. SWITCH BOARDS | Zoom/focus cùng ROI, layer isolate | Border bounds, panel centers, labels/anchors, arc sweep và thin strokes |
| FID-02 | LIGHT SWITCHES | Toggle layers, pan/zoom 0.5×/1×/2×/4× | Circle/spokes, red symbols, no glyph/fill merging; captions wrap đúng |
| FID-03 | POWER OUTLETS | Isolate green symbols + text; hover/click | Center/radius/spacing, text width/line count, no selection bleed |
| FID-04 | SMALL REV TRIANGLE FOR PAPERSPACE | Focus text/leader; select rồi deselect | Multi-line vs single-line, weight/family, box width/attachment/baselines; leader/arrow không bị xóa |
| FID-05 | CABLE AND DUCTS | Zoom linetype/curves và toggle style mode | T/P/U/EX glyph cadence, dash lengths/phase, cable curves và lineweight đúng |
| FID-06 | Layer metrics | Chọn layer, occurrence counting policy | Total length vs bounds width/height, no glyph triangle edges/double counted blocks |
| FID-07 | Nested/mirrored/nonuniform blocks | Select native entity and occurrence | OCS/WCS mapping, matrices/bounds, ellipse transform và attribution layer0/XREF |
| FID-08 | Text rich/rotated/columns/Unicode | Resize box/edit only in authorized QA fixture | Hard/soft wrap, spacing Exactly/AtLeast, weight/italic/width factor, glyph holes preserved |
| FID-09 | Curve/hatch/pattern/detail | Isolate fine details, compare overlay | Arc/Bezier/bulge/extrema, hatch holes/clip/order, omission report for unsupported |

Select bằng click/drag/keyboard thực. Có thể project known world points để tìm pixel trên stroke/glyph nhưng click đi qua picker thật. Không gọi `editor.select()` làm bằng chứng picking hoạt động. Kiểm chọn text không chọn khung/line cạnh bên, chọn line không chọn cả glyph/block. Lặp clear selection và di chuột ra khỏi ROI trước screenshot để crosshair/highlight không che nội dung.

## 4. Snap cases

| Case | Setup / thao tác | Expected |
|---|---|---|
| SNAP-01 | Di chuột đúng LINE endpoint/midpoint, click điểm | Candidate source/segment đúng, point WCS analytic; không snap vào tessellation samples |
| SNAP-02 | ARC qua góc 0, bulged polyline, mirrored normal | Midpoint nằm nửa sweep/arc-length policy, không ở chord center |
| SNAP-03 | Circle/ellipse quadrants và center | Full transformed axes/plane; no fake circle inference từ bbox |
| SNAP-04 | Nested INSERT/XREF repeated handles | source namespace + occurrence ID đúng; đúng insertion/world point |
| SNAP-05 | Intersection và apparent intersection ở Z khác | Phân biệt exact3D/projected2D; không ghi apparent thành intersection native |
| SNAP-06 | Perpendicular/tangent/nearest theo anchor/cursor | Solver/domain/tolerance đúng, không chỉ static list giả |
| SNAP-07 | Dense text/circle/line lân cận | Screen priority/aperture và excluded source đúng; không text glyph edge steal midpoint |
| SNAP-08 | Zoom/pan/DPR 1/2, viewport resize | Aperture CSS px ổn định; camera projection/world transform đúng |
| SNAP-09 | Hide/freeze/lock và move/rotate/scale/edit | Index invalidation/refit đúng, không chọn điểm cũ hoặc hidden geometry theo policy |
| SNAP-10 | Large drawing LSX và layer isolate | Index query thay vì toàn scene scan; latency/memory measured, cancellation không leak |

Mỗi test lưu cursor CSS pixel, camera/matrix, chosen mode, exact/approx status, candidate WCS, parameter, entity/occurrence/segment ID và reference expected. Lưu projected snap marker screenshot và click result tọa độ thật; static candidate existence chưa đủ kiểm interaction.

## 5. Tolerance và gates

Chốt tolerance theo drawing units sau calibration: ví dụ khởi đầu `1e-6 × max(1, drawingDiagonal)` cho analytic point consistency, nhưng phải dùng absolute cap theo domain để không cho drawing lớn che lỗi; số cuối do fixture/oracle quyết định. Tessellation chord error và metric integration error có tolerance riêng. Không dùng tolerance raster để sửa native geometry.

Presentation baseline sau registration: displacement/bbox/baseline khoảng ≤1 CSS pixel ở viewport chuẩn là mục tiêu ban đầu, line count/wrap và font substitution/weight phải đúng expected policy; review edge masks/ink bounds thay vì chỉ SSIM toàn trang. Chốt thresholds sau khi đo oracle anti-aliasing; chưa có con số pass đã được xác nhận. Color/theme difference kiểm ở pass riêng. Không dùng per-layer registration hoặc nới threshold theo tên file để pass.

Gates: 0 unexplained geometry/identity mismatch trong strict subset; expected missing/unsupported có report, không giả pass. Không font fallback im lặng; measurements rõ method/unit/coverage; no native snap on approximate display vertices; per-layer totals/visibility/draw order đúng policy. Nếu một ROI fail phải giữ evidence, sửa nguyên nhân, chạy lại cùng case trước mở rộng.

Performance budgets đề xuất, cần baseline trên máy ghi rõ: snap query p95 ≤16 ms, p99 ≤33 ms trong viewport phổ biến; UI thao tác cơ bản không long-task kéo dài vì rebuild index; scene+snap memory và first-load parse đo riêng. Chưa được claim đã đạt chỉ từ unit test. LSX có gần triệu objects nên snapshots/chunks/LOD bắt buộc có stress test, không serialize toàn scene qua CDP.

## 6. Test API docs và contract

Docs UI kiểm ở 1440×900 và 390×844: navigation/search/status badges, runtime/proposed distinction, bearer chỉ memory, cURL không chứa token thật, health/capabilities GET, file upload raw DWG khi người test chọn, job polling và artifact preview bounded. Planned conversions không được Execute. Check exact key enum gồm THREEJSVIEW, reject array/all/unknown keys trong contract tests khi endpoint được triển khai.

OpenAPI/runtime parity: mọi operation runtime có handler và matching status/error/content type; planned endpoints nằm spec khác. Browser no console/page errors, no external CDN requests, no credentials stored. Kiểm keyboard focus, narrow layout không che controls, request response hiển thị bằng textContent để tránh HTML injection từ file/server.

## 7. Trạng thái kiểm chứng

Contract mới nhất dùng `formatForm` và `formatTo` cùng 7 keys, kiểm cả chiều snapshot THREEJSVIEW → 6 định dạng tài liệu. Thêm roundtrip từ scene đã edit: layer trống/hidden/locked, indexed/interleaved/shared buffers/drawRange/material groups, merged source ranges, instances, parent/negative/nonuniform transforms, origin rebasing, helpers excluded, glyph holes, native vs recovered curves và edited/deleted source reconciliation. Sau export/reload kiểm metrics/text/bounds/visibility/identity/snap bằng browser thật và native/viewer oracle; chi tiết [plan 19](19-viewport-input-and-format-pair-plan.md).

Lượt lập plan đã đọc source BE/FE và SVG exporter, xem ảnh người dùng, có metadata PDF fixture. Chưa chạy live production viewer hoặc sửa các rendering/snap bugs. URL/file/version/session và oracle render là input bắt buộc ở lần test viewer thực tế; không dừng việc viết contract/docs vì thiếu phiên production. Docs UI local có thể test bằng browser riêng và ghi evidence riêng, không dùng nó làm bằng chứng layer fidelity đã đạt.

Docs UI đã kiểm live tại `http://127.0.0.1:8099/docs` bằng Playwright hiện có ở frontend và Chrome riêng: 1440×900, 390×844, health/capabilities, search, proposal key selection, token không lọt vào cURL, upload TITLE DWG → poll job → tải report. Không console errors/external requests. Browser connector không có session khả dụng và Node hiện tại là 16 nên không dùng helper yêu cầu Node 22; QA script riêng `node tools/smoke_docs.cjs` dùng Playwright dependency đã có, không cài vào converter. Override paths qua `CAD_QA_PLAYWRIGHT`/`CAD_QA_CHROME` khi cần. Browser được đóng sau test; ảnh ở `out/docs-desktop.png`, `out/docs-mobile.png`. [Evidence](validation/2026-10-24-docs-ui.json) chỉ xác nhận docs UI, không phải viewer fidelity.
