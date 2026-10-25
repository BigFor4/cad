# Kế hoạch kiểm chứng và phát hành

## Hiện trạng bằng chứng

Lượt lập kế hoạch chưa có corpus DWG được xác nhận dùng cho sản phẩm, chưa chạy converter và chưa chứng minh native interoperability. SVG trong các assets của frontend hiện tại không phải corpus DWG. Ví dụ JSON trong repo là synthetic có ghi nguồn.

Không dùng cùng một reader và writer tự viết làm bằng chứng duy nhất: chúng có thể cùng hiểu sai format. Cần ứng dụng CAD độc lập có quyền sử dụng, chạy ở QA để OPEN/AUDIT/readback và lấy ground truth. Đây là kiểm tra kết quả, không phải engine/converter production. Nếu không có oracle này, chỉ công bố self-consistency và chưa đóng compatibility gate.

## Corpus tối thiểu theo gate

| Gate | Dữ liệu tối thiểu dự kiến | Coverage |
|---|---|---|
| G0 | ≥2 file AC1015, ≥2 file AC1032 tạo/thu hợp lệ | Header, maps, giải được ít nhất 1 section thực mỗi format; decode native entity là stretch goal, chưa phải gate |
| G2 | ≥40 fixture có đáp án | Empty layers, off/frozen/locked, primitives, bulges, blocks, groups, units/OCS |
| G3 | ≥80 fixture + ≥20 bản vẽ thực được phép dùng | AC1015 writer, native GROUP, nested INSERT, no-op/change, invalid input |
| G5 | ≥150 fixture + ≥50 bản vẽ thực, stratified hai version family | AC1032, metadata/styles/layouts, SVG edit, failure cases, performance |

Đây là mức khởi điểm lập kế hoạch, không lấy số file thay cho coverage. Mỗi fixture có manifest: provenance/quyền sử dụng, format, creation application/version, features, SHA-256, ground truth procedure, expected supports/issues, input/output comparisons.

Không lấy fixtures/source trong repo thư viện CAD khác vào sản phẩm nếu trái yêu cầu. Ưu tiên tự vẽ các case đơn giản trong công cụ CAD được quyền dùng và dữ liệu người dùng cho phép. Không commit drawing khách hàng vào Git; có private local fixture store và manifest đã khử dữ liệu nhạy cảm.

## Các lớp kiểm tra

1. Binary vectors: every bit encoding, endian/sign/overflow, EOF tại mọi boundary, CRC trước/sau sửa, corrupt size/map/compression.
2. Object graph: unique handles, owners/typed pointers, classes/tables/dictionaries, dangling references, cycles, block recursion, layer 0 inheritance.
3. Geometry: native primitive formulas, transformed curves, extrusion, zero/negative sweep, rational splines, integration failure và tolerance budgets.
4. Semantics: layer flags/group membership/attributes/text/dimension override/linetype/HATCH boundary/layout/XDATA invariants.
5. SVG: own exporter → importer, external subset, viewBox/units/transforms, stale/missing metadata, duplicate IDs, unrecognized edits.
6. Native DWG: writer output → own reader và CAD oracle; so sánh thêm output do oracle SAVE/READBACK, không chỉ ảnh screenshot.
7. Service: owner isolation, paging, hash/version/cache keys, retry/cancel/lease fencing, crash giữa write/rename/DB update.
8. Offline: chặn outbound ở backend/worker/browser theo migration scope, chạy open/properties/layers/measure/export/save/reopen.

## Ca hình học bắt buộc

- LINE 3D và zero length; circles/arcs qua 0°, positive/negative bulge, closed/open polyline, repeated vertices.
- Ellipse full/partial, weighted spline, invalid knot vectors, near degenerate curve và không hội tụ.
- INSERT lồng, array rows/columns, mirror/negative scale, nonuniform scale, base point khác 0, normal không +Z.
- Layer 0 trong block, ByBlock/ByLayer, empty native GROUP, overlapping groups, UI group khác native group.
- mm/inch/unitless; tọa độ khoảng 1e9 với segment nhỏ, số rất nhỏ, float overflow/NaN input từ JSON.
- TEXT unicode/codes/codepage, thiếu font, MTEXT format chưa hỗ trợ; dimension text override không trùng chiều dài hình học.
- HATCH có holes/islands và association; XREF missing/cyclic/overlay; layouts/viewport freeze và clipping.

## Round trip và bảo toàn

| Trường hợp | Kỳ vọng |
|---|---|
| Tải lại DWG không đổi bằng original-copy | SHA-256 byte-identical; không nhận đây là chứng minh writer |
| Model/SVG semantic không đổi | IDs/types/parameters/memberships/resources/unit giữ đúng phạm vi đã decode |
| Thay LINE hợp lệ | Chỉ endpoints + các derived extents/metrics được đổi; layer/group/owner khác giữ đúng |
| Sửa INSERT instance | Definition không đổi ngoài ý định, occurrence transform đúng; kiểm tra nested identity |
| SVG bị strip metadata | Semantic mode fail rõ, không tự chuyển geometry mode |
| Unknown class có dependency chưa hiểu | Strict modified export fail với report; original vẫn tải được |
| Downgrade có khai báo | Report ghi trước entity/property sẽ approximate/drop; output không mang nhãn lossless |

## Ngưỡng chấp nhận đề xuất

- Release corpus: 100% file trong **ma trận công bố** không crash/hang và không có silent data loss; unsupported inputs có lỗi/report đúng.
- Inventory số layer/GROUP/definition/entity/property cần giữ phải khớp ground truth trong scope. Unknown counts luôn hiện ra.
- Geometry analytic: `max(absTolerance(unit), 1e-9 × characteristic size)` là ngưỡng đầu, phải có large-coordinate precision analysis. Spline/integration có ngưỡng riêng và estimated error.
- Native oracle: file mở trực tiếp, AUDIT không phát hiện lỗi cấu trúc cần sửa, readback giữ invariants; mọi exception được phân loại và không coi output repair là pass mặc định.
- Visual regression chỉ là bằng chứng bổ sung; pixel giống không chứng minh dimension/block/XDATA còn nguyên.

## Hiệu năng và input không tin cậy

Đo trên host được mô tả CPU/RAM/OS/build, tập 5/25/100 MiB và nhiều mật độ entity. Ghi wall time, peak RSS, object count, output size, numeric iterations. Sau G2 mới chốt SLA; số đo chưa tồn tại không được ghi thành đảm bảo.

Khởi điểm để thử limits: 100 MiB input/file, 1 GiB decompressed aggregate/job, 1 triệu objects, nesting 64, timeout 10 phút/job; đây là defaults dự kiến cần hiệu chỉnh, không phải tuyên bố đạt tải. Kiểm tra output vượt limit luôn có diagnostic, không partial DWG download.

Mutation/fuzz harness tự viết với deterministic seeds; compiler sanitizers là build tooling. Thử integer overflow, offset out of bounds, decompression expansion, CRC mismatch, dangling handle, repeated use recursion, ZIP traversal, XML entity/DTD và long SVG paths. Không execute macro/script/external reference.

## Release checklist có sản phẩm review

- Coverage registry, corpus manifest, per-fixture reports, known limitations và engine/schema/build IDs.
- API implementation khớp draft đã cập nhật, contract checks và auth/isolation tests đạt.
- Native oracle report và numeric error report; không chỉ console “success”.
- Network egress report cho tất cả luồng migration; source storage/app Spaces scope ghi rõ.
- Restore backup + rollback engine/schema/version đã diễn tập, không ghi đè source original.
- Bản vẽ có class quan trọng chưa hỗ trợ được chặn trước export, UI hiển thị lý do cụ thể.
