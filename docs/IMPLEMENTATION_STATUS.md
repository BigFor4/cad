# Checklist triển khai — đọc trước khi tiếp tục

Entry point tiếp tục: **[kế hoạch 2026-10-27](2026-10-27/README.md)**.
Các yêu cầu mới và toàn bộ việc mở được gom tại đó; lượt bàn giao chỉ cập nhật tài liệu.
Kế hoạch bổ sung cho text layer/Properties/convert file lớn (lập 26/10 21:13): **[docs/2026-10-26-2113](2026-10-26-2113/README.md)**. Đây là plan, chưa triển khai; không thay thế D00–D09/B01–B13.
Ưu tiên hiện hành: D00 baseline → D05 pan / D01 socket → D02/D03/D06/D08 → D07/D04/D09, rồi backlog B01–B13.
Các mục F01–F20 dưới đây giữ bằng chứng lịch sử 24–25/10, không phải kết quả test vừa chạy lại.
Auth, MongoDB/MinIO và Docker đã được người dùng chấp thuận/triển khai trực tiếp
trong converter; xem [F12–F15](finish/2026-10-25-account-storage-docker.md).
Giữ chính xác `formatForm`/`formatTo`, một request một đích; không alias/batch/all,
CAD SDK, cloud conversion hoặc converter bên ngoài. MinIO là storage, không phải
engine chuyển đổi CAD. 42 hướng vẫn là roadmap. [Audit docs](validation/2026-10-25-plan-audit.md).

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
- [x] F11 — [Startup data-dir lock](finish/2026-10-24-startup-lock.md): dừng phiên QA cũ không có job, CLI báo rõ duplicate instance; giữ nguyên OS lock. Phạm vi offline stdlib; account mode có requirements.txt riêng.
- [x] F12 — Account/session/ownership, metadata nhỏ MongoDB, nguồn và artifacts MinIO, signed upload/download, durable worker và cleanup trong converter Python.
- [x] F13 — FE auth/library/modal/upload/reopen/export, dùng trực tiếp converter và MinIO presigned URLs.
- [x] F14 — Docker build/chạy API + convert worker cùng image, MongoDB/MinIO/SMTP và healthchecks.
- [x] F15 — Account/library đủ 9 locale, chọn ngôn ngữ và eye toggle; shared ApiError sửa lỗi module entry point 4xx thành 500.

F12–F15: [phạm vi, bằng chứng và giới hạn](finish/2026-10-25-account-storage-docker.md).
- [x] F16 — Đợt sửa display ECS: font loader, HATCH, LTYPE dash/text, dimension block và cached MULTILEADER; reconvert job mới. [Kết quả và phần còn thiếu](finish/2026-10-25-ecs-display.md).
- [x] F17 — Logical file/version, active/default/explicit links, modal/menu, source format inference và rebuild giữ job/key/settings. [Evidence](finish/2026-10-25-versions-exports.md).
- [x] F18 — SVG/PDF static subset, SVG/DXF/PDF/CADVIEW export, corpus API 31 file: 26 succeeded-partial/5 còn mở. [Plan 23](23-versions-exports-and-corpus-plan.md).
F05/F09 là các kết quả có scope/ngày riêng; các ảnh mới vẫn có lỗi, không coi
font hoặc fidelity hiện tại đã khớp toàn bộ AutoCAD. Dữ liệu local cũ chưa được
migration/gán owner cụ thể.

## Gate fidelity plan 22 vẫn mở — theo dõi hiện hành tại backlog ngày 27/10

- [ ] L00 — Cùng source SHA/job/layout/layer state; đăng ký camera/ROI và inventory handles.
- [ ] L01 — Font mapping/assets/loader và metrics thống nhất converter–FE.
- [ ] L02 — Simple/complex linetype, scale/phase/text/shape và inheritance.
- [ ] L03 — HATCH pattern, clipping/islands, transform và resource bounds.
- [ ] L04 — Leader/dimension/ký hiệu thiếu theo source handle và instance path.
- [ ] L05 — Reconvert thành job mới, live comparison, selection/snap/export và evidence.

Chi tiết gate: [22-ecs-layer-fidelity-repair-plan](22-ecs-layer-fidelity-repair-plan.md).
Tất cả gate L00–L05 còn mở; F16 đã sửa subset rendering và kiểm tra live. Không chuyển toàn bộ plan 22 vào finish.

## Backlog bổ sung: content / URL trước converter

- [ ] U01 — Shared staging/hash/validation/atomic publish cho hai cách nhận nguồn.
- [ ] U02 — HTTPS downloader: URL/DNS/peer/redirect checks, limits/timeouts, secret redaction.
- [ ] U03 — Source-import async jobs/phases/result sourceVersionId, auth/slots, restart cleanup.
- [ ] U04 — Dùng lại pipeline preflight/convert; cùng bytes qua content/URL cho cùng hash/geometry/metrics.
- [ ] U05 — Sau gate mới bật runtime OpenAPI/capabilities/Execute URL, cập nhật BE examples.
- [ ] U06 — Integration/security/live browser regression và evidence theo plan 21.

## Đang làm / bước tiếp theo theo thứ tự

1. [ ] N01 — Hoàn thiện viewport collector: material groups/drawRange mapping, InstancedMesh, parent visibility, edit/delete identity. Hiện groups/instances bị reject; test geometry thật trước khi bật capability.
2. [ ] N02 — Registration ECS SVG/PDF/viewport cùng sheet/units/plot policy; lineweight/linetype/variable width/hatch/curves. Chưa đạt layer-by-layer hoặc PDF match; phần sửa ảnh hiện tại theo L00/L02/L03/L04/L05 của plan 22.
3. [ ] N03 — Text nâng cao: SHX/substitution, columns/stack/underline/oblique/background/shaping; font load/metrics đang ưu tiên theo L01. Không lấy 1 MTEXT pass làm chứng nhận mọi text.
4. [ ] N04 — Dynamic snap/screen policy: nearest/intersection/perpendicular/tangent, half-arclength, visibility/priority. Hiện chỉ static BVH candidates.
5. [ ] N05 — Migration BE/FE đầy đủ theo plan 07: app `dwg-react` hiện đã có adapter diagnostic profile, API format pair và source/user ownership (F12/F13); chưa chứng minh mọi repo/legacy flow trong plan gốc đã được chuyển, đầy đủ version/edit semantics hay gỡ hết fallback của các hệ thống đó.
6. [ ] N06 — DXF BLOCK/INSERT/styles/layouts, independent OPEN/AUDIT; SVG reader/writer giữ metadata. F18 có SVG static subset; full metadata/clip/CSS chưa đạt.
7. [ ] N07 — PDF vector parser/display-list/writer: F18 có classic-xref paths trang đầu và vector writer; clip/text input/pages/OCG đầy đủ còn mở. Corpus mới nhất 31/31 có display subset; ảnh PDF mới vẫn thiếu nhiều nội dung, theo D02/B05.
8. [ ] N08 — F20 đã có DWF6/W2D 2D display subset; còn plot/resource/font/clip/markup fidelity, DWF writer và DWFx package/XPS codecs. Theo B07, không làm lại reader subset từ đầu.
9. [ ] N09 — DWG writer theo version gate + OPEN/AUDIT; giữ opaque/native graph trước strict-native replay. Chưa DWG export.
10. [ ] N10 — Bổ sung 10 header DWG chưa decode, entity families/XREF/layouts/plot; fuzz/quota/corpus, đủ 42 hướng theo profile đã kiểm chứng.

**Điểm bắt đầu lần tiếp theo: [README ngày 2026-10-27](2026-10-27/README.md), D00 rồi D05/D01.** Bốn file từng lỗi đã có bản xem subset ở F20; full fidelity của chúng vẫn mở, theo B07–B09.
N01 và U01–U06 vẫn mở; chỉ tiếp tục khi đến scope tương ứng. URL importer không
được coi đã có chỉ vì MinIO trả signed URL. N02 phải dùng đúng source SHA; chưa
registration thì không coi PDF/modelspace cùng sheet. Chỉ đánh dấu gate xong sau
code + regression + evidence + giới hạn rõ ràng.

## Quy tắc lưu tài liệu

- `docs/finish/`: báo cáo đầu việc đã làm, ngày/hash/kết quả/test; cập nhật README folder khi thêm mốc.
- `docs/validation/`: evidence JSON nhỏ; bản vẽ/snapshot/render lớn ở `out/` hoặc `data/` đã ignore.
- Plan 14–19, 21 và 22 còn dở; usage/architecture giữ ngoài finish để tiếp tục tra cứu.
- Không chuyển cả plan lớn vào finish chỉ vì một profile chạy được. Không sửa ngược audit lịch sử; thêm mốc mới có link truy vết.

## F19 — Text, export và UI subset (25/10)

[Code/test/ảnh kiểm chứng](validation/2026-10-25-text-export-layer-checks.md): 60 Python pass, 2 browser pass, 9 FE unit pass; build/lint pass. [Phần hoàn tất](finish/2026-10-25-text-export-ui-subset.md), [plan 24 còn mở](24-text-export-layers-and-dwg-coverage.md). Đã sửa center/spacing/font resource, glyph selection, snapshot export, PDF numeric/bounds, cây layer/header và docs locale; chưa có DWG writer hoặc full text/layer fidelity.

## F20 — DWF, ACIS edge display và DWG lớn (25/10)

[31/31 file có bản xem qua API Docker](finish/2026-10-25-corpus-display-readers.md), nguồn giữ nguyên SHA-256. 65 Python pass gồm storage thật; 4 browser pass; 13 FE unit/i18n pass. Vinmec nạp overview + 150 tile, FE chỉ xem và tải tối đa 4 tile theo vùng; đã sửa snap fallback gây treo trên file thật. DWF là 2D plot subset, 3D là wireframe; decoder legacy, DWFx, full native fidelity và DWG writer vẫn mở.
