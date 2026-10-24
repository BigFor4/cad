# F03–F09: reader fix, format-pair API và viewport subset

Triển khai ngày 24/10/2026, ưu tiên contract plan 19. Python standard library, bridge ES module dùng Three.js do host cung cấp; không thêm CAD/PDF SDK, cloud hay external converter.

## Đã đạt

- R21 flag 2 không còn nhầm encrypted; flag 1 vẫn chặn, RS/CRC vẫn kiểm. 8 AC1021 mới qua inventory, 0 decode errors; chưa chứng nhận mọi entity được hỗ trợ.
- Shared scene giữ source/occurrence/handle/instancePath, WCS matrix/layers/analytic geometry. Length loại text/fill edges; unknown total trả null.
- MTEXT ECS 22453: Arial bold, wrap `SMALL REV` / `TRIANGLE FOR` / `PAPERSPACE`. Native ink width 10439.290586630288, layout 10439.290586630286 drawing units; tách logical advance và ink bounds.
- Immutable source → preflight → async conversion exact `formatForm`/`formatTo`. Một target + report/metrics. Runtime 3 readers × 3 writers = 7 hướng khác format + 2 normalize; codecs chưa có/strict-native trả 422.
- THREEJSVIEW packet, snapshot input, render/capture/static snap BVH. DXF ASCII geometry subset reader/writer; SVG subset writer dùng shared text layout.
- Sửa ellipse kín start/end decimal lệch `2π` thành tiny arc: canonical full-ellipse DXF interval và tolerance analytic reader. Regression từ real ECS.
- Docs UI 10 operations, upload/JSON/response/cURL, đã browser smoke desktop/mobile.

## Bằng chứng

[JSON tổng hợp](../validation/2026-10-24-conversion-subset.json) ghi hashes/counters/giới hạn. ECS SHA256 `0e66cbf4795b2c76e4448c47baf4896242fa88ededd351bef2b7e1f532cbf70c`.

Trang QA `http://127.0.0.1:8101/` load **78 layers, 29.825 render objects, 1.249 texts** từ real packet. Click thực vào midpoint handle 2027A07 tìm đúng snap analytic. Capture có 31.044 analytic entities + 20 raw objects/78 layers. API chạy DWG và captured viewport → SVG/DXF/THREEJSVIEW; publish đúng target, không sửa nguồn. 34 tests ban đầu pass; sau regression ellipse là 35 tests.

Browser capture giữ measured layer length sai khác lớn nhất 0; DXF writer → reader tự viết sai khác lớn nhất khoảng `1.54e-8` drawing unit. **Self-roundtrip chưa là independent CAD interoperability check.**

Ảnh local: [toàn drawing](../../out/ecs-three-full.png), [MTEXT](../../out/ecs-three-text.png), [click midpoint](../../out/ecs-three-snap.png), [docs desktop](../../out/docs-desktop.png), [docs mobile](../../out/docs-mobile.png). Không commit full CAD geometry. Chạy lại bằng [script QA](../20-conversion-runtime.md).

## Chưa đạt

Chưa hoàn thành plan 17/18/19: không DWG/DWF/DWFx/PDF writer; không SVG/PDF/DWF reader; chưa đủ DXF blocks/styles, InstancedMesh/material groups, dynamic snap/native replay. Không tương thích ngầm native-scene-v3. Palette preview/lineweight/linetype/hatch/plot và font nâng cao còn thiếu. QA dùng model dark, không đánh đồng bản in PDF. Chưa registration SVG/PDF từng layer, chưa sửa production BE/FE, chưa AutoCAD OPEN/AUDIT. Mọi report `complete=false`.

Tiếp theo **N01 collector decomposition**, rồi các gate theo [checklist](../IMPLEMENTATION_STATUS.md). Plan lớn chưa chuyển vào finish.
