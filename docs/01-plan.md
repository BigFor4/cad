# Kế hoạch triển khai chi tiết

Cập nhật contract cuối cùng: [plan formatForm/formatTo và viewport mesh input](19-viewport-input-and-format-pair-plan.md) quy định 7 nguồn/7 đích, 42 hướng, một đích/request; THREEJSVIEW có cả input lẫn output. Các ma trận ít format hơn dưới đây là baseline lịch sử.

Ngày lập: 24/10/2026, Asia/Bangkok. Đây là ước lượng kỹ thuật, chưa phải cam kết phát hành.

Cập nhật sau implementation/corpus: [roadmap 13 mã header](12-version-roadmap.md) điều chỉnh thứ tự phát triển theo các codec đã có. Hiện có reader một phần AC1021/24/32 và [HTTP adapter](13-running-service.md); AC1015 trong baseline bên dưới chưa được triển khai. Python stdlib đang là core thực tế; C++ chỉ chọn sau profiling. Các mốc dưới đây là kế hoạch gốc, không phải trạng thái runtime hiện tại.

Phạm vi mới theo yêu cầu bổ sung: [kế hoạch DWG/DXF/DWF/DWFx/SVG](14-multiformat-conversion-plan.md) và [đánh giá 28 file CAD local](finish/15-expanded-corpus-assessment.md). Các hướng chuyển đổi mới vẫn là kế hoạch, chưa có codec/writer runtime tương ứng.

Phạm vi mới nhất: [PDF vector, ma trận 6 format/30 hướng và xuất theo key](16-vector-pdf-and-universal-conversion-plan.md). Mỗi request gửi một `formatTo` và chỉ xuất đúng định dạng đó. PDF là input/output chính trong plan mới, chưa phải capability của service hiện tại.

## 1. Kết quả cần đạt và phạm vi

Xây repo độc lập, core C++ tự viết và API Python dùng standard library. Hệ thống nhận DWG, lập inventory, đọc dữ liệu theo ma trận hỗ trợ, xuất canonical JSON/SVG, nhập chỉnh sửa và ghi DWG bằng bộ ghi tự viết. Mọi đường xử lý production không dùng API cloud hoặc engine CAD ngoài.

Yêu cầu “đủ thông tin” được nghiệm thu theo **phiên bản × loại object × read/render/measure/edit/write/preserve**. Không thể nghiệm thu chỉ bằng việc hình hiển thị trông giống bản gốc. Chưa có cơ sở cam kết mọi file DWG, đặc biệt custom object, AEC/Civil và solid 3D.

Phạm vi phát hành đầu: AC1015 (DWG 2000) 2D giới hạn. Phạm vi kế tiếp: AC1032 (DWG 2018 format family), chỉ với tập object đã qua kiểm chứng. Không đổi magic header để giả hỗ trợ phiên bản khác. Không tự hạ phiên bản đầu vào.

Các phiên bản AC1018/AC1021/AC1024/AC1027 được nhận diện và báo trạng thái, chưa mặc định được đọc/ghi chỉ vì có cấu trúc tương tự. Bổ sung chúng là work package riêng sau corpus; AC1021 có container riêng. Phần 3D đầy đủ, solver ràng buộc, dynamic block evaluation, ACIS, AEC/Civil, VBA, file bảo vệ và font layout đầy đủ nằm ngoài baseline này.

## 2. Định nghĩa hoàn thành

| Nhóm yêu cầu | Bằng chứng nghiệm thu |
|---|---|
| Tự viết | Lịch sử Git + provenance module; không CAD SDK/executable hay mã vendored/copied |
| Không cloud | Worker chạy được khi chặn outbound, toàn bộ tài nguyên local; UI không fallback cloud ở các luồng đã chuyển |
| Layers | Bảng layer đầy đủ kể cả trống/off/frozen/locked; flags, màu, linetype, lineweight, plot, nguồn XREF |
| Groups | Phân biệt layer filter/group, native GROUP, BLOCK/INSERT; membership và instance path truy vấn được |
| Hình học | Native parameters + OCS/WCS/UCS/projection/unit; entity trong block có tọa độ occurrence đúng |
| Phép đo | Kết quả có method/tolerance/status, không lấy tessellation hiển thị làm độ dài CAD |
| SVG | SVG độc lập để xem và SVG kèm dữ liệu CAD cho semantic round trip; có report phần chưa biểu diễn được |
| DWG output | CAD độc lập OPEN/AUDIT/readback thành công, không repair bất ngờ, không mất object ngoài policy |
| API | Hợp đồng OpenAPI tương ứng implementation, owner/version isolation, async job bền vững, lỗi rõ ràng |
| Bảo toàn | Không âm thầm bỏ dữ liệu; unknown records có inventory; strict write bị chặn khi chưa chứng minh an toàn |

## 3. Nhân lực dự kiến

- 1 kỹ sư C++ chuyên binary format/container/writer.
- 1 kỹ sư C++ chuyên CAD geometry/object model/SVG.
- 1 kỹ sư Python/backend kiêm tích hợp frontend và worker.
- 1 kỹ sư QA/automation/performance, tăng tải sau khi có reader; giai đoạn đầu hỗ trợ corpus và oracle.
- Review định kỳ với người có kinh nghiệm CAD; khả năng bổ sung chuyên gia phụ thuộc kết quả spike.

Tuần kỹ sư là 5 ngày công tập trung. Thời gian lịch không bằng tổng effort chia máy móc cho số người: writer phụ thuộc object model, interop phụ thuộc fixture và công cụ kiểm tra. Một người làm toàn bộ có thể cần khoảng 3–5 năm công tập trung trước dự phòng cho baseline này; không nên áp lịch nhóm cho cá nhân.

## 4. Backlog có đầu ra và phụ thuộc

Tất cả số dưới đây là **tuần kỹ sư**, khoảng min–max, chưa có dự phòng.

| ID | Công việc cụ thể | Effort | Phụ thuộc | Đầu ra / tiêu chí đóng |
|---|---|---:|---|---|
| W00 | Chốt ma trận, thu corpus có quyền dùng, tạo ground truth, quy trình provenance | 3–5 | — | Manifest fixture, scope read/write riêng, 2 bản DWG mẫu có đáp án |
| W01 | Cấu trúc C++/Python, CLI, model schema, IPC, local storage, DB job stdlib | 4–6 | W00 sơ bộ | Job tái khởi động được, schema versioned, không dependency bên thứ ba |
| W02 | Bit reader/writer, endian, signed integers, bitdouble, modular types, bounds, CRC | 5–8 | W00 | Golden vectors độc lập, mutation tests, sanitizer không lỗi |
| W03 | AC1015 header/sections/handles/classes/object framing/read pipeline | 6–10 | W02 | Inventory mọi object trong file hỗ trợ, lỗi offset/CRC có diagnostic |
| W04 | Header variables, bảng layer/style/linetype + LINE/POINT/ARC/CIRCLE/polyline | 8–12 | W03,W01 | Đọc layer trống, native coordinates/flags/handles đúng ground truth |
| W05 | Dictionaries/GROUP/layer filters, BLOCK/INSERT/ATTRIB, XREF graph, layouts | 8–14 | W04 | Block lồng/array/normal/mirror, nhóm chồng lấn, missing XREF đúng |
| W06 | Geometry kernel, transforms OCS/WCS, exact/numerical metrics, aggregate | 5–8 | W04; W05 cho occurrence | Độ dài/diện tích có budget sai số, không đếm definition hai lần |
| W07 | SVG exporter tự viết: geometry, layer view, defs/use, styles, metadata | 5–8 | W04,W06 | SVG xem được, transform khai báo, enriched bundle có IDs/hash |
| W08 | AC1015 writer: graph, handles, sections, offsets, CRC, validation | 10–16 | W03–W05 | File mới + file sửa mở/audit/readback được bằng CAD độc lập |
| W09 | SVG parser subset, path/transform/style, semantic reconciliation, change set | 8–12 | W07,W06; W08 cho DWG output | Nhập SVG ngoài theo geometry mode; semantic edit chỉ trong whitelist |
| W10 | AC1032 container reader tự viết, compression/page maps/streams/object variants | 12–20 | W02,W03, fixture thật | Đọc đúng AC1032 corpus; không coi parser AC1015 là parser AC1032 |
| W11 | AC1032 writer, maps/checksums/serialization, version policy | 12–22 | W08,W10 | Output AC1032 qua oracle, không downconvert ngoài yêu cầu |
| W12 | TEXT/MTEXT, ellipse/spline, HATCH, DIMENSION cơ bản, XDATA/XRECORD/style | 14–24 | W04–W06,W08; W10 cho modern | Từng entity có support row riêng; text font fallback và dimension limits rõ |
| W13 | API đủ vòng đời, paging, jobs/leases/retry/cancel, quotas, nội bộ auth, offline | 6–10 | W01; tăng dần theo W04+ | Hợp đồng implement đầy đủ cho release; worker crash/restart không mất job |
| W14 | Adapter backend/frontend, geometry queries, export/save versions, gỡ cloud | 5–8 | W07,W08,W13 | Không Puppeteer/DrawingWeb/cloud fallback trên đường đã chuyển |
| W15 | Corpus regression, interop oracle, malformed input, hiệu năng, release runbook | 10–16 | Xuyên suốt; đóng sau W11–W14 | Báo cáo per-fixture + per-feature, resource limits, rollback thử thành công |

Tổng W00–W15: **121–199 tuần kỹ sư**. Nên dự phòng R&D thêm **30–50%** ở bước lập ngân sách; không cộng lặp phần dự phòng vào từng task. Chưa tính mọi phiên bản trung gian và các phần ngoài baseline. Nếu discovery phát hiện object quan trọng chưa được đặc tả đủ, phải cập nhật effort/scope thay vì giữ deadline bằng cách bỏ dữ liệu.

## 5. Mốc lịch và gate

| Mốc | Khoảng lịch cho nhóm trên | Gate và sản phẩm có thể review |
|---|---|---|
| G0 — spike | Tuần 1–3 | Tối thiểu 2 AC1015 + 2 AC1032 hợp lệ; decode header, định vị map và giải được ít nhất 1 section thực mỗi format; ghi evidence và unknowns |
| G1 — binary foundation | Tháng 1–2 | W02 + inventory AC1015; negative inputs không đọc vượt buffer; model/API contract được review |
| G2 — read/SVG alpha | Tháng 3–4 | AC1015 subset: layer/group/block cơ bản, native geometry, metrics, SVG + report; chưa hứa xuất DWG |
| G3 — AC1015 round trip | Tháng 5–8 | Native writer qua oracle, semantic SVG subset, unsupported edits bị chặn; API và facade dùng thử |
| G4 — modern alpha | Tháng 8–12 | AC1032 read/write cho subset đã công bố; inventory so với oracle; có thể trễ nếu W10/W11 phát sinh |
| G5 — baseline release | Tháng 12–18 | Release corpus đạt, SVG/DWG APIs đủ scope, cloud paths gỡ hết trong migration scope, tài liệu vận hành |

Mốc 12–18 tháng là khoảng thực hiện **trước khi các rủi ro lớn hiện thực hóa**; dự phòng có thể kéo dài mốc. Chưa được coi các tháng này là SLA. Không có ngày hoàn thành hợp lý cho “mọi DWG, mọi object, mọi SVG” khi chưa giới hạn phạm vi.

Đường găng chính: W00 → W02 → W03 → W04/W05 → W08 → W11 → W15. Nhánh modern: W02 → W10 → W11. Python API/corpus/SVG có thể chạy song song nhưng không thay thế native writer gate.

Nếu G0 không định vị/giải được section thật: tổng hợp byte offsets, điều kiện lỗi, thiếu spec/fixture, mở timebox nghiên cứu bổ sung hoặc thu hẹp version. Không đưa engine khác vào production để che phần chưa làm. Tiếp tục những nhánh model/API có ích độc lập.

## 6. Sprint khởi động cụ thể

### Sprint 1 — tuần 1–2

1. W00: xác nhận nguồn fixture, lấy mẫu AC1015 và AC1032 do người dùng được quyền cung cấp/tự tạo; chưa tìm thấy corpus DWG phù hợp trong khảo sát workspace hiện tại.
2. Tạo bảng oracle: units, layer flags/name, số objects theo type, handles, GROUP membership, block transforms, native lengths.
3. Viết CLI `inspect` tối thiểu bằng code mới: signature/version, kích thước, bounds, header fields đã xác định; không báo thành công chỉ vì magic hợp lệ.
4. Triển khai bitstream primitives và golden vectors theo tài liệu, lưu design note nguồn cho từng encoding.
5. Thử AC1032 section/page map song song; lưu evidence phân biệt đọc header và giải object.
6. Review model/roundtrip/API draft có trong repo; lập issue IDs từ W00–W15 nếu sau này có remote.

### Sprint 2 — tuần 3–4

1. Đóng G0 hoặc ghi gap cụ thể; re-estimate từng work package bằng kết quả thật.
2. Đọc AC1015 object map và common header; inventory unknown objects không âm thầm bỏ.
3. Tạo original storage + job persistence proof, immutable version + source hash.
4. Có output JSON đầu tiên từ DWG thật; đối chiếu 1 layer và 1 LINE với oracle.
5. Chốt fixture bổ sung cho OCS, polyline bulge, nested block, empty layer, large coordinates.

### Sprint 3–4 — tuần 5–8

1. Bổ sung layer table, LINE/CIRCLE/ARC, kiểm tra handles/ownership.
2. Hoàn thiện query prototype, metrics native và SVG alpha cho tập entity nhỏ.
3. Thử writer file mới tối thiểu song song sau khi structure ổn định; xác minh CAD độc lập càng sớm càng tốt.
4. Báo cáo coverage: entities read/unknown, section integrity, thời gian, memory; không dùng số dòng code làm tiến độ.

## 7. Các hạng mục tách riêng sau baseline

- Thêm AC1018/AC1021/AC1024/AC1027: phải có reader/writer fixture/gate riêng, không giả định đã được bao gồm trong 121–199 tuần.
- Font SHX/TrueType layout phức tạp, shaping/kerning, MTEXT toàn bộ: tự viết là dự án con; text extraction không đồng nghĩa render giống tuyệt đối.
- Dynamic blocks/constraints/associative networks: bảo toàn cấu trúc chỉ khi serializer đủ; evaluation/solver cần scope riêng.
- ACIS solids, materials, 3D rendering, AEC/Civil/Mechanical/custom applications: không có ước lượng đáng tin trước discovery chuyên biệt.
- File encrypted/password/signature: nhận diện và từ chối rõ; không giữ chữ ký số cũ sau thay đổi nội dung.
- Production HTTP/TLS implementation hoàn toàn mới nếu standard library + hạ tầng gateway sẵn có không đáp ứng tải/kiểm thử: phải re-estimate, không lén thêm framework.

## 8. Rủi ro và cách khép lại

| Rủi ro | Tác động | Hành động có đầu ra |
|---|---|---|
| Spec công khai có khoảng trống | Không decode/write được class thực | Coverage row + fixture tối giản + nghiên cứu timebox; chưa hỗ trợ thì strict fail |
| Tự reader/writer cùng mắc một lỗi | Output trông đúng nội bộ nhưng CAD khác không mở | Bắt buộc independent OPEN/AUDIT/readback, oracle report gắn release |
| Unknown object tham chiếu thay đổi | Mất dữ liệu hoặc dangling handles | Bảo toàn original; changed export chặn đến khi dependency/serializer an toàn |
| Chưa có DWG corpus/oracle | Không kiểm chứng được cam kết | G0 yêu cầu fixture thật; chỉ dùng synthetic làm ví dụ hợp đồng |
| Hiểu nhầm SVG là mô hình CAD | Mất blocks/dimensions/XDATA/Z | Semantic bundle + reconciliation; geometry mode có giới hạn riêng |
| Tự viết text/font và XML/CSS | Tăng effort/attack surface | Subset công bố, resource bounds, không full browser rendering |
| Frontend còn mở DWG bằng cloud runtime | Backend thay xong vẫn phụ thuộc cloud | Audit toàn bộ open/property/export/save/legacy fallback, test outbound bị chặn |
| “Không cloud” bao gồm cả Spaces | Scope vượt converter | Service mới local; migration storage ứng dụng là nhánh riêng trong docs/07 |

## 9. Sản phẩm của lượt lập kế hoạch này

Repo local mới, tài liệu thiết kế, backlog/effort/gates, hợp đồng API/schema và dữ liệu ví dụ tự tạo. Không sửa hai repo ứng dụng hiện có. Không có kết quả convert DWG thật, endpoint chạy, hay tuyên bố tương thích đã được kiểm chứng trong lượt này.
