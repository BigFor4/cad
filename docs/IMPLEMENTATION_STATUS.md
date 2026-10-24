# Checklist triển khai — đọc trước khi tiếp tục

Cập nhật 24/10/2026. Yêu cầu có hiệu lực: **21 (content/URL source) → 19 → 17 → 18 → 16/14 → các plan ban đầu**. Sửa đổi muộn hơn được ưu tiên. Giữ chính xác `formatForm`/`formatTo`, một request một đích; không alias/batch/all, không cloud/CAD SDK hoặc converter bên ngoài. 42 hướng là roadmap.

## Các mốc đã hoàn tất trong phạm vi ghi rõ

- [x] F01 — Reader CLI một phần AC1021/AC1024/AC1032, corpus ban đầu và HTTP reader adapter. [Audit lịch sử](finish/11-corpus-results.md).
- [x] F02 — Inventory 27 DWG + 1 DWF và PDF structure research. [Audit lịch sử](finish/15-expanded-corpus-assessment.md).
- [x] F03 — R21 FileDepList flag 2 coi unknown; flag 1 vẫn chặn; giữ checksum/RS. 8 mẫu trước bị chặn đều qua inventory, 0 decode errors.
- [x] F04 — Shared scene subset, transforms WCS, analytic/numerical length và snap tĩnh. Layer trống có mặt; tổng chưa đầy đủ trả null, phần đo được tách riêng.
- [x] F05 — Text metrics TTF hệ điều hành, inline font/bold/italic, wrap/spacing/attachment cơ bản. ECS handle 22453 đúng Arial đậm 3 dòng; ink width khớp native trong 1 drawing unit.
- [x] F06 — Immutable documents/preflight/conversions, exact formatForm/formatTo, một đích + report/metrics; route chưa có trả 422. Docs UI/OpenAPI 10 operations.
- [x] F07 — THREEJSVIEW diagnostic-analytic-0.1 output và snapshot input; bridge giữ layer IDs/transforms, analytic geometry khi buffer chưa đổi. Raw Line/Mesh/Points subset; loại helper.
- [x] F08 — DXF ASCII AC1024 geometry subset reader/writer và SVG subset writer. Sửa ellipse kín bị roundoff thành tiny arc. ECS viewport capture/DXF self-roundtrip kiểm phần length hỗ trợ.
- [x] F09 — Live QA riêng trên ECS packet: 78 layers, MTEXT, click midpoint, capture và 6 API conversion jobs thành công. Docs desktop/mobile, upload/poll/report không console errors.

F03–F09 có [báo cáo và evidence](finish/2026-10-24-conversion-subset.md). Đây là các đầu việc nhỏ đã xong, **không phải hoàn tất toàn bộ plan 17/18/19**. Mọi codec vẫn `complete=false`, chưa có AutoCAD oracle.

- [x] F10 / U00 — [Plan 21](21-content-and-url-source-plan.md), proposal URL import và docs UI hai cách content/URL. Hoàn tất thiết kế/tài liệu, **chưa có URL downloader**. [Báo cáo tài liệu](finish/2026-10-24-source-input-design.md).
- [x] F11 — [Startup data-dir lock](finish/2026-10-24-startup-lock.md): dừng phiên QA cũ không có job, CLI báo rõ duplicate instance; giữ nguyên OS lock. Không cần requirements.txt cho stdlib runtime.

## Backlog bổ sung: content / URL trước converter

- [ ] U01 — Shared staging/hash/validation/atomic publish cho hai cách nhận nguồn.
- [ ] U02 — HTTPS downloader: URL/DNS/peer/redirect checks, limits/timeouts, secret redaction.
- [ ] U03 — Source-import async jobs/phases/result sourceVersionId, auth/slots, restart cleanup.
- [ ] U04 — Dùng lại pipeline preflight/convert; cùng bytes qua content/URL cho cùng hash/geometry/metrics.
- [ ] U05 — Sau gate mới bật runtime OpenAPI/capabilities/Execute URL, cập nhật BE examples.
- [ ] U06 — Integration/security/live browser regression và evidence theo plan 21.

## Đang làm / bước tiếp theo theo thứ tự

1. [ ] N01 — Hoàn thiện viewport collector: material groups/drawRange mapping, InstancedMesh, parent visibility, edit/delete identity. Hiện groups/instances bị reject; test geometry thật trước khi bật capability.
2. [ ] N02 — Registration ECS SVG/PDF/viewport cùng sheet/units/plot policy; lineweight/linetype/variable width/hatch/curves. Chưa đạt layer-by-layer hoặc PDF match.
3. [ ] N03 — Text nâng cao: SHX/substitution, columns/stack/underline/oblique/background/shaping. Không lấy 1 MTEXT pass làm chứng nhận mọi text.
4. [ ] N04 — Dynamic snap/screen policy: nearest/intersection/perpendicular/tangent, half-arclength, visibility/priority. Hiện chỉ static BVH candidates.
5. [ ] N05 — Migration BE/FE thực tế: explicit adapter diagnostic profile, API format pair, source/user ownership. Chưa sửa hai repo BE/FE hoặc tắt fallback cũ của chúng.
6. [ ] N06 — DXF BLOCK/INSERT/styles/layouts, independent OPEN/AUDIT; SVG reader/writer giữ metadata. Hiện không SVG input.
7. [ ] N07 — PDF vector parser/display-list/writer: fonts/clip/graphics-state/pages/OCG/units. Chưa có PDF conversion runtime.
8. [ ] N08 — DWF package/W2D decoder/writer và DWFx package/XPS codec. Chưa có runtime.
9. [ ] N09 — DWG writer theo version gate + OPEN/AUDIT; giữ opaque/native graph trước strict-native replay. Chưa DWG export.
10. [ ] N10 — Bổ sung 10 header DWG chưa decode, entity families/XREF/layouts/plot; fuzz/quota/corpus, đủ 42 hướng theo profile đã kiểm chứng.

**Điểm bắt đầu lần tiếp theo: U01**, đọc plan 21 trước khi triển khai ingestion mới; sau U01–U06 tiếp tục N01 theo plan 19 collector/decomposition. N02 phải dùng đúng source SHA; chưa registration thì không coi PDF/modelspace cùng sheet. Chỉ đánh dấu gate xong sau code + regression + evidence + giới hạn rõ ràng.

## Quy tắc lưu tài liệu

- `docs/finish/`: báo cáo đầu việc đã làm, ngày/hash/kết quả/test; cập nhật README folder khi thêm mốc.
- `docs/validation/`: evidence JSON nhỏ; bản vẽ/snapshot/render lớn ở `out/` hoặc `data/` đã ignore.
- Plan 14–19 và 21 còn dở, usage/architecture giữ ngoài finish để tiếp tục tra cứu.
- Không chuyển cả plan lớn vào finish chỉ vì một profile chạy được. Không sửa ngược audit lịch sử; thêm mốc mới có link truy vết.
