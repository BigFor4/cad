# Kế hoạch hỗ trợ các phiên bản DWG và cung cấp API cho BE

Ngày 24/10/2026, Asia/Bangkok. Tài liệu này cập nhật thứ tự thực hiện trong kế hoạch ban đầu theo corpus thật; không xóa các gate bảo toàn/interop của [kế hoạch tổng](01-plan.md). Reader thực tế hiện dùng Python stdlib; chỉ chuyển module nóng sang C++ sau profiling. Không dùng engine/SDK CAD, mã converter có sẵn hoặc cloud.

Cập nhật corpus: fixture counts dưới đây thuộc snapshot 10 DWG ban đầu. [Audit lịch sử](finish/15-expanded-corpus-assessment.md) có 27 DWG + 1 DWF; [mốc FileDepList](finish/2026-10-24-conversion-subset.md) đã mở lại inventory của 8 AC1021 trước bị chặn. [Kế hoạch đa định dạng](14-multiformat-conversion-plan.md) mở rộng codecs; không lấy mã nhận diện làm chứng nhận đọc được mọi file cùng format.

## 1. Kết quả nghiên cứu

Header là mã định dạng lưu, không phải định danh duy nhất của phiên bản phần mềm đã tạo file. Một AutoCAD đời mới có thể lưu format cũ. Nhận diện đúng sáu byte đầu không xác nhận payload hợp lệ, object được hỗ trợ hoặc hiển thị đúng.

[Autodesk DwgVersion](https://help.autodesk.com/cloudhelp/2024/ENU/OARX-ManagedRefGuide/files/OARX-ManagedRefGuide-Autodesk_AutoCAD_DatabaseServices_DwgVersion.html) xác nhận các mốc format. [Autodesk về định dạng lưu 2019–2026](https://www.autodesk.com/support/technical/article/caas/sfdcarticles/Native-File-Format-for-saving-drawing-files-in-AutoCAD-2022.html) xác nhận các bản này tiếp tục dùng format DWG 2018. Cập nhật 25/10: [Autodesk 2027](https://help.autodesk.com/cloudhelp/2027/ENU/AutoCAD-Customization/files/GUID-D029509F-A2A0-4A7E-BDD5-FE95E7235C5C.htm) xác nhận tiếp tục DWG 2018 đến AutoCAD 2027. Xem [plan 24](24-text-export-layers-and-dwg-coverage.md) cho nghiên cứu mới.

[Open Design Specification](https://static.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf) mô tả riêng tổ chức R13–R15, R2004, R2007, R2010, R2013, R2018. Đây là đặc tả tham khảo, không phải SDK được sử dụng. Không coi nó là bằng chứng đủ cho các format trước R13: nhánh legacy phải có fixture và nghiên cứu riêng. Không sao chép implementation từ dự án khác.

## 2. Ma trận hiện tại và việc cần làm

| Header | AutoCAD | Trạng thái đọc hiện tại | Công việc để mở hỗ trợ |
|---|---|---|---|
| AC1002 | Release 2.5 | Chỉ nhận diện | Legacy container/header/entity/table; khảo sát fixture 2.5 riêng |
| AC1003 | Release 2.6 | Chỉ nhận diện | Khác biệt 2.6 so với 2.5; regression chéo |
| AC1004 | Release 9 | Chỉ nhận diện | Codec R9 riêng; encoding, block/layer và record boundaries |
| AC1006 | Release 10 | Chỉ nhận diện | Codec R10; coordinate/extrusion, tables, flags |
| AC1009 | R11 / R12 | Chỉ nhận diện | Codec R11/R12, polyline/vertex, handles/blocks, code pages |
| AC1012 | R13 | Chỉ nhận diện | Section directory, sentinel, CRC, class/object map; tách biến thể C2/C3 |
| AC1014 | R14 | Chỉ nhận diện | R13-family differences, ownership/handles, object properties |
| AC1015 | 2000 / 2000i / 2002 | Chỉ nhận diện | R15 framing, header variables, entity variations, layouts |
| AC1018 | 2004–2006 | Chỉ nhận diện | Có thể tái sử dụng primitive R2004 LZ; cần framing/object codec 2004, text encoding và fixture riêng |
| AC1021 | 2007–2009 | Reader một phần; 1 fixture | Đã có RS/checksum/container riêng; ưu tiên sửa 1.671 object partial LSX và native types còn thiếu |
| AC1024 | 2010–2012 | Reader một phần; 8 fixture | Mở rộng styles/layouts/header và kiểm chứng độc lập; giải quyết tài nguyên thiếu |
| AC1027 | 2013–2017 | Chỉ nhận diện | Kiểm framing/maintenance, datastore flag và các thay đổi class/entity; không chỉ thêm magic vào whitelist |
| AC1032 | 2018–2027 | Reader một phần; 1 fixture | MULTILEADER/contexts, text/font, dimension/render, independent QA |

Chưa có DWG writer cho bất kỳ dòng nào. `read=partial` không có nghĩa mọi type trong format đọc được. SVG là preview có omissions, không phải semantic round trip. `cad_native/versions.py` là registry runtime; chỉ nâng trạng thái khi codec và bằng chứng tương ứng đã có.

## 3. Thứ tự triển khai và đầu ra

Ước lượng dưới là tuần kỹ sư bổ sung ở phạm vi reader 2D có giới hạn, chưa gồm dự phòng, writer, 3D/ACIS đầy đủ hoặc mọi custom object. Không cộng máy móc vào ước lượng cũ vì có phần trùng phạm vi. Mỗi nhánh có quyền giữ trạng thái nghiên cứu nếu chưa đủ tài liệu/fixture.

| Mốc | Công việc | Đầu ra và điều kiện chuyển mốc | Ước lượng |
|---|---|---|---|
| S0 | Adapter BE cho reader đang có | Upload bytes → job → JSON/SVG; capability thật; auth nội bộ; bounded queue; tests và chạy fixture thật | 1–2 |
| S1 | Củng cố AC1021/24/32 | Phân loại partial records, hỗ trợ primitive thiếu, units/header; báo cáo delta coverage; kiểm placement/draw order độc lập | 6–10 |
| S2 | AC1027 | Codec riêng theo flags/maintenance, ít nhất corpus định dạng thật, checksum + native property tests | 4–8 |
| S3 | AC1018 | Container/object framing và codepage/string khác modern; native tables/entities và SVG subset | 8–14 |
| S4 | AC1015 → AC1014 → AC1012 | R13–R15 family và biến thể; each-version fixtures, no-op inventory, ownership, OCS/block/style | 20–32 |
| S5 | AC1009 | R11/R12 codec riêng và cả hai nguồn mẫu; geometry + layer/block/attributes | 12–20 |
| S6 | AC1006 | R10 codec; không reuse record layout của R11 khi chưa chứng minh | 8–14 |
| S7 | AC1004 | R9 codec và fixture/encoding/negative coordinates/scale regression | 8–14 |
| S8 | AC1002 → AC1003 | Reverse engineering có kiểm soát, đặc tả nội bộ, parser và khác biệt 2.5/2.6 | 12–20 |
| S9 | QA/hardening xuyên phiên bản | Oracle độc lập, malformed corpus, memory/time limits, concurrency, atomic publication, API contract/versioning | 12–20 |

S0 đã có implementation đầu tiên trong lượt công việc này, chưa phải dịch vụ production hoàn chỉnh. Thứ tự S2/S3 tận dụng phần hiện có; legacy có cách lưu khác nên tách nhánh. Tổng khoảng 91–154 tuần kỹ sư cho bảng reader này; cần re-estimate sau mỗi spike, đặc biệt S5–S8. Nhóm 3–4 người có thể chia codec/geometry/QA, nhưng không suy ra ngày phát hành chỉ bằng phép chia effort.

## 4. Backlog theo cấu trúc kỹ thuật

Mỗi format phải hoàn thành các bước: nhận diện → file/section/page boundaries → checksum → compression nếu có → class/tables → handle/object framing → common properties → entity-specific codec → ownership/graph → OCS/WCS/INSERT → SVG subset → independent validation. Hỏng container phải fail; thiếu object serializer phải báo unsupported, không fallback cloud hoặc giả hạ version.

Nhóm hình học ưu tiên: LINE/ARC/CIRCLE/POINT, LWPOLYLINE và POLYLINE/VERTEX, ELLIPSE/SPLINE, BLOCK/INSERT/MINSERT/ATTRIB, TEXT/MTEXT/STYLE, HATCH, DIMENSION/LEADER/MULTILEADER, GROUP/DICTIONARY/XRECORD. Layer table, ByLayer/ByBlock, visibility, SORTENTSTABLE, xref namespace, units và lengths phải có provenance. REGION/ACIS/WIPEOUT/custom objects là work package riêng; inventory không được quảng cáo là hình học đã đọc đủ.

Text cần code page cũ, Unicode mới, font mapping, alignment/rotation/width factors, SHX/MTEXT formatting và thiếu tài nguyên. Block cần basepoint, nonuniform/negative scale, extrusion, nested arrays, attributes, circular references, XREF attach/overlay, clipping và missing references. Layout cần model/paper space, viewport/UCS và visibility override; không dùng top-view modelspace thay cho mọi layout.

## 5. Corpus và nghiệm thu từng phiên bản

1. Thu mẫu gốc có quyền dùng, lưu hash/provenance; không đổi sáu byte magic hoặc dùng writer của chính reader làm fixture duy nhất. Đặc biệt cần mẫu thật cho 10 mã chưa có codec và các biến thể maintenance của mã đã có.
2. Mỗi format tối thiểu 5 fixture đơn tính năng độc lập và 3 drawing thực tế, gồm block lồng, layer trống/ẩn, text, OCS khác +Z, tọa độ âm, scale khác 1 và draw order. R11/R12 và R13 C2/C3 phải tách biến thể khi có fixture.
3. Ghi expectation bằng ứng dụng CAD độc lập trong QA: layer/object counts, block names, reference IDs, điểm world, góc, scale, lengths, bounds, visibility và layout. Không đưa ứng dụng QA vào pipeline production.
4. Kiểm độ chính xác số theo unit và tolerance công bố. Ảnh render bổ sung cho dữ liệu hình học; không dùng ảnh trông đúng làm bằng chứng semantic preservation.
5. Chạy regression toàn corpus cũ, truncated streams/bad CRC/cyclic blocks/oversized counts, resource boundaries và failure publication. Không có silently dropped entities; mỗi omission có type/count/source.
6. Chỉ nâng capability cho format và feature đã vượt gate. “Đọc đủ mọi object của mọi format” không có ngày hoàn thành bảo đảm, vì custom/AEC/Civil/ACIS cần đặc tả và test riêng.

## 6. API và vận hành BE

Adapter hiện tại là [runtime API](13-running-service.md), tách khỏi 39 operations dự thảo. Nó chạy local/private HTTP, nhận raw bytes, lưu source bất biến theo UUID, chạy một Python subprocess worker, trả job trạng thái và stream artifacts. Không cho request truyền server path hay URL tài nguyên. JSON là `reader-0.1`, chưa phải canonical contract.

Các bước mở rộng tiếp theo: resource bundle/XREF upload có path validation và quota; idempotency/source hashes; model/entity/occurrence pagination và filters; signed owner context hoặc isolation theo tenant; persistent scheduling/retry/cancel; disk quota/retention; worker RAM/cgroup/process limits; bounded HTTP concurrency; reverse proxy HTTPS/request limits; tracing và metrics. Hiện không tự retry job sau restart: job bị gián đoạn chuyển failed rõ ràng.

BE xác thực user và kiểm quyền job ID trước mỗi lần proxy/download; service bearer là identity của BE, không phải authentication từng user. Không đưa token xuống trình duyệt. Chưa expose trực tiếp lên Internet hoặc chạy nhiều service instance dùng chung data-dir. API `succeeded` nghĩa reader hoàn tất, vẫn có `complete=false` và báo cáo unsupported.

## 7. SVG → DWG và writer

Sau gate reader/canonical model: semantic SVG + sidecar gắn source hash/revision, giữ native data và edit whitelist; presentation SVG chỉ nhập được geometry với unit rõ ràng. Writer tự viết phải tạo đầy đủ header/sections/handles/ownership/CRC và serializer cho từng format đích. Không giữ unknown bytes rồi tự cho là relocation an toàn. Strict export bị chặn nếu không chứng minh được bảo toàn.

Ước lượng riêng ban đầu: 8–14 tuần kỹ sư cho semantic SVG import/edit mapping giới hạn, 40–80 cho writer 2D một format đích đầu tiên và independent readback/AUDIT; chưa đủ dữ liệu ước lượng writer cả 13 format. Mỗi format đích có gate OPEN/AUDIT/readback/semantic comparison riêng. Giữ original-copy khác với conversion; không đổi magic header để “convert”.

## 8. Rủi ro và quyết định cần evidence

Thiếu fixture/đặc tả legacy, proprietary custom geometry, font assets và XREF làm giảm fidelity; ghi missing/unsupported thay vì suy đoán. Python lớn có thể tốn nhiều RAM; profiling rồi mới chọn C++ cho decompressor/object loops hoặc streaming model. Dịch vụ hiện chưa có OS hard memory limit; timeout không thay thế memory quota. Mỗi milestone phải xuất coverage report và cập nhật estimates/capabilities, không biến số mã header nhận diện thành số format đã hỗ trợ đầy đủ.
