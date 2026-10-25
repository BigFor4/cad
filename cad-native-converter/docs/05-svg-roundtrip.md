# Nghiên cứu và thiết kế SVG ↔ DWG

## 1. Phạm vi và trạng thái

Tài liệu này là thiết kế cho repository ở giai đoạn lập kế hoạch; các khả năng dưới đây chưa phải tính năng đã triển khai.
Core đọc/ghi DWG, hình học và diễn giải SVG path sẽ tự viết bằng C++; API và xử lý tài liệu dùng Python standard library.
Không dùng SDK CAD, thư viện CAD/SVG/XML bên ngoài, dịch vụ chuyển đổi cloud hoặc sao chép mã nguồn từ dự án khác.
Tài liệu công bố được dùng để nghiên cứu định dạng; thuật toán, mô hình dữ liệu, implementation và tests phải do dự án tự xây dựng.
Phạm vi hỗ trợ được công bố theo phiên bản DWG, loại entity, phép chỉnh sửa và tính năng SVG cụ thể.

SVG bất kỳ không chứa đủ dữ liệu để suy ra mọi thông tin DWG gốc.
Để giữ ngữ nghĩa CAD, cần SVG mở rộng, mô hình chuẩn hóa đi kèm và bản DWG gốc bất biến.
W3C cho phép metadata và dữ liệu namespace riêng phục vụ round trip dữ liệu mô hình: [SVG document structure](https://www.w3.org/TR/SVG/struct.html#ForeignNamespaces).

## 2. Hai chế độ nhập độc lập

| Chế độ | Đầu vào | Cam kết thiết kế | Điều kiện thất bại |
|---|---|---|---|
| `semantic` | SVG do hệ thống xuất và bundle/bản revision tương ứng | Giữ dữ liệu CAD trong phạm vi reader/writer đã kiểm chứng | Metadata thiếu, revision sai, ánh xạ mơ hồ hoặc chỉnh sửa chưa hỗ trợ |
| `geometry` | SVG bên ngoài thuộc subset công bố | Nhập hình học 2D, thuộc tính và đơn vị theo quy tắc khai báo | Thành phần SVG không hỗ trợ hoặc thiếu thông tin bắt buộc để xác định scale |

`semantic` không tự chuyển thành `geometry` khi mất metadata.
Client muốn chuyển chế độ phải tạo yêu cầu mới và nhận báo cáo thay đổi phạm vi bảo toàn.
Chế độ `geometry` không hứa khôi phục DIMENSION native, dynamic block, GROUP, XREF, Z, XDATA hoặc associativity vốn không tồn tại trong SVG đầu vào.
Writer DWG chưa hỗ trợ đầu ra yêu cầu phải trả lỗi capability; không đổi phần mở rộng SVG/DXF thành `.dwg` để báo thành công.

## 3. Bundle và dữ liệu chuẩn hóa

Bundle gồm `original.dwg`, `model.json`, một hoặc nhiều SVG theo layout, `manifest.json` và tài nguyên đính kèm được quản lý.
`original.dwg` bất biến; mỗi lần chỉnh sửa tạo một revision và nhật ký thay đổi mới.
`model.json` chứa geometry, quan hệ CAD, thuộc tính gốc đã hiểu và thông tin định vị nguồn.
SVG là biểu diễn hiển thị có ánh xạ tới mô hình, không thay thế toàn bộ cơ sở dữ liệu CAD.
Các layer ẩn/tắt/frozen vẫn nằm trong mô hình dù bị loại khỏi một bản preview cụ thể.
Manifest ghi schema version, engine version, source hash, model hash, revision, DWG version, đơn vị, projection và các capability thực sự sử dụng.
Mỗi tài nguyên có ID, checksum, loại và trạng thái hiện diện; thiếu XREF/font/image được báo riêng.
Bundle không tự tải HTTP resources hoặc mở đường dẫn ngoài vùng dữ liệu được cấp cho job.
Giới hạn kích thước giải nén, số file, độ sâu thư mục và tên đường dẫn phải được kiểm tra trước khi xử lý bundle.

ID entity của dự án độc lập với handle DWG; lưu cả hai cùng revision nguồn.
Một entity trong block có định danh definition; mỗi lần xuất hiện có thêm instance path và chỉ số hàng/cột nếu là array INSERT.
Không dùng tên layer, thứ tự DOM hoặc thứ tự entity trong file làm định danh duy nhất.
Model lưu riêng layer tables, CAD GROUP membership, block definitions, INSERT instances và XREF dependency graph.
Raw bytes/unknown fields được giữ làm chứng cứ và chẩn đoán; trạng thái này không đồng nghĩa đã hiểu hay có thể ghi lại an toàn.

## 4. Hợp đồng enriched SVG

Root metadata có schema version, drawing ID, revision, model hash, source hash và mô tả hệ tọa độ.
Mỗi phần tử hình học có ID ổn định, `data-cad-entity-id`, loại representation và liên kết tới occurrence nếu cần.
`data-cad-layer-id`, `data-cad-block-id` và metadata quan hệ phục vụ truy vết; không suy ra toàn bộ cấu trúc CAD chỉ từ cây DOM.
Namespace riêng dùng trong XML; các thuộc tính `data-*` dùng cho thông tin cần được đọc ổn định khi nhúng vào HTML.
W3C mô tả khác biệt phân tích namespace trong HTML và XML: [foreign namespaces and private data](https://www.w3.org/TR/SVG/struct.html#ForeignNamespaces).
Geometry hash được tính trên biểu diễn chuẩn hóa của thuộc tính hình học, transform và ID liên quan; không hash nguyên chuỗi XML để phát hiện sửa hình.
Thay đổi whitespace, thứ tự thuộc tính hoặc XML formatting không được tạo chỉnh sửa CAD giả.
Mỗi SVG projection có ma trận model→SVG và mô tả mặt phẳng; không suy ngược chiều Z từ hình chiếu 2D.
Độ chính xác serialize số phải cấu hình được và đủ cho tolerance đã công bố; không ép tọa độ CAD thành số nguyên để tiết kiệm file.
Geometry nguồn đầy đủ vẫn nằm trong JSON kể cả khi đường cong hiển thị được xấp xỉ.

## 5. Đối chiếu chỉnh sửa và metadata cũ

1. Xác thực bundle, quyền truy cập drawing, schema, revision và source/model hashes với bản bất biến phía server.
2. Phân tích SVG bằng parser có giới hạn tài nguyên; kiểm tra IDs trùng, references vòng và thành phần ngoài subset.
3. Chuẩn hóa hình học và tích lũy transform theo cây; so sánh từng geometry hash với bản đã xuất.
4. Phân loại entity không đổi, chỉnh sửa, thêm, xóa và trường hợp không ánh xạ được.
5. Chuyển chỉnh sửa được hỗ trợ thành operation rõ ràng trên canonical model; ghi before/after và nguồn operation.
6. Kiểm tra ràng buộc block, GROUP, owner references, dimension/hatch associations và phụ thuộc tài nguyên.
7. Kiểm tra capability writer đối với toàn bộ graph bị ảnh hưởng; chạy preflight trước khi sinh DWG.
8. Ghi revision mới, đọc kiểm chứng đầu ra và tạo fidelity report; chỉ công bố artifact sau khi checks bắt buộc đạt.

Metadata nói entity chưa đổi nhưng SVG path đã đổi là xung đột cần reconcile, không được bỏ qua hình mới.
Metadata mất sau khi qua editor ngoài phải trả `SEMANTIC_METADATA_MISSING`; không tái tạo nghĩa CAD bằng suy đoán.
ID không có trong revision trả `UNKNOWN_ENTITY_ID`; ID trùng hoặc ánh xạ nhiều nghĩa trả `ENTITY_MAPPING_AMBIGUOUS`.
Revision/hash cũ trả `STALE_REVISION` hoặc `MODEL_HASH_MISMATCH`; client phải rebase trên revision hợp lệ.
Entity native có representation gồm nhiều path phải có quy tắc đối chiếu theo cả nhóm representation.
Sửa một path con của DIMENSION/HATCH rendered output không mặc định là sửa native entity tương ứng.

## 6. Layer, GROUP, BLOCK và XREF

LAYER giữ name, visibility/off, frozen, locked, color, linetype, lineweight, plot flag và liên kết phụ thuộc.
CAD GROUP giữ name/description, selectability và danh sách member IDs riêng; `<g>` chỉ là grouping của SVG.
GROUP có thể giao với layer/block relationships, nên model dùng graph membership thay vì ép mọi quan hệ thành cây.
BLOCK giữ base point, entity definitions và attributes; INSERT giữ insertion, rotation, scale XYZ, extrusion và array parameters.
Phải lưu thuộc tính gốc BYLAYER/BYBLOCK và giá trị effective đã resolve riêng để tránh làm phẳng inheritance.
Các trường nguồn được mô tả tại [Autodesk LAYER](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-D94802B0-8BE8-4AC9-8054-17197688AFDB.htm), [GROUP](https://help.autodesk.com/cloudhelp/2018/ENU/AutoCAD-DXF/files/GUID-5F1372C4-37C8-4056-9303-EE1715F58E67.htm) và [INSERT](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-28FA4CFB-9D5E-4880-9F11-36C97578252F.htm).
XREF giữ reference/overlay mode, đường dẫn quản lý, trạng thái resolved/missing và chuỗi transform của các tham chiếu lồng nhau.
Không tự bind/explode XREF khi xuất lại; thao tác này phải là operation riêng có báo cáo tác động.
SVG `<defs>/<use>` là cách biểu diễn reuse trong subset, không phải bằng chứng đầu vào có native block hoặc XREF.
Chỉnh sửa block definition và chỉnh sửa một INSERT instance là hai operation riêng; API phải chỉ ra phạm vi ảnh hưởng.

## 7. Đơn vị, tọa độ và số đo

Lưu đơn vị gốc, trạng thái unitless, scale khai báo, hệ OCS/WCS, elevation, extrusion và chuỗi transform cho từng occurrence.
Autodesk quy định entity planar thường dùng OCS, entity 3D có thể dùng WCS và DIMENSION trộn hai hệ: [Object Coordinate Systems](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-D99F1509-E4E4-47A3-8691-92EA07DC88F5.htm).
SVG có hệ tọa độ viewport, viewBox và các transform riêng; trục Y ban đầu hướng xuống: [W3C coordinates and units](https://www.w3.org/TR/SVG/coords.html).
SVG generic phải resolve width/height/viewBox và đơn vị; nếu không xác định được scale CAD thì yêu cầu `unit`/`scale` rõ ràng.
Nếu nhận quy ước px→đơn vị vật lý, lưu quy ước và giả định trong manifest; không coi đó là đơn vị DWG gốc đã được biết.
Phép đổi model→SVG phải có thể kiểm chứng độc lập; singular transforms không được dùng cho thao tác đảo ngược semantic.
API baseline tách `length3d`, `projectedLength` và `area`; perimeter là phần mở rộng có phương pháp riêng. Mỗi số đo có unit, method, tolerance, status và coordinate space.
Độ dài lấy từ geometry canonical sau transform phù hợp, không lấy trực tiếp từ độ dài path trong trình duyệt.
LINE/arc/circle dùng công thức giải tích; ellipse và spline dùng phương pháp số tự viết với kiểm soát hội tụ và sai số.
Nonuniform scale cần áp dụng vào đường cong trước khi đo; không nhân mọi chiều dài với một scale duy nhất.
Các tổng theo layer/GROUP có tùy chọn đếm definition hay occurrence và quy tắc chống đếm lặp rõ ràng.
Không tính được thì trả `null` cùng lý do; giá trị `0` chỉ dùng cho chiều dài thực sự bằng không.

## 8. Đường cong, text, dimension và hatch

LINE, ARC, CIRCLE, ELLIPSE, polyline/bulge và SPLINE giữ loại native cùng các tham số nguồn đã giải mã.
SPLINE cần degree, knots, control points, weights, flags và các dữ liệu bổ sung theo phiên bản; path hiển thị không thay thế cấu trúc này.
SVG path có line, cubic/quadratic Bézier, elliptical arc và compound subpaths: [W3C path specification](https://www.w3.org/TR/SVG/paths.html).
Generic importer có thể ánh xạ Bézier sang SPLINE và arc sang ARC/ELLIPSE khi điều kiện hình học phù hợp; tolerance và thay đổi loại phải được báo.
Polyline có bulge phải giữ hướng, cung vượt góc 0°, closed flag và zero-length segments theo quy tắc công bố.
TEXT/MTEXT giữ Unicode, nội dung định dạng native, alignment, style và font references đã đọc được.
Không hứa font engine đầy đủ: SHX, font thiếu, textPath, chữ dọc và rich text cần capability riêng hoặc lỗi/giới hạn rõ ràng.
Outline text là hình học; không được tự báo rằng nội dung và khả năng sửa TEXT native vẫn còn nguyên.
DIMENSION giữ definition points, dimension type/style, overrides, measurement và association graph khi reader đã hỗ trợ.
Displayed dimension text có thể bị override và khác số đo thực: [Autodesk common dimension fields](https://help.autodesk.com/cloudhelp/2018/ENU/AutoCAD-DXF/files/GUID-EDD54EAC-A339-4EBA-AEA6-EC8066505E2B.htm).
HATCH giữ boundary loops/holes, pattern parameters, elevation và association; SVG fill không tự chứa đầy đủ nghĩa native này.
Clipping, pattern appearance và hatch associations phải được kiểm tra riêng; không đồng nhất hình giống nhau với dữ liệu CAD tương đương.

## 9. Ma trận chỉnh sửa semantic dự kiến

| Thao tác | Mức hỗ trợ dự kiến | Điều kiện |
|---|---|---|
| Không sửa | Trả bản gốc | Không yêu cầu đổi phiên bản hay thay tài nguyên; checksum đầu ra bằng đầu vào |
| Đổi màu/lineweight/layer | Milestone cơ bản | Reader/writer hỗ trợ entity, layer tables và inheritance bị ảnh hưởng |
| Di chuyển/rotate primitive planar | Milestone cơ bản | Phép đổi hợp lệ và giữ đúng OCS/elevation |
| Sửa endpoint, radius, polyline vertex | Milestone cơ bản | Loại native và constraints liên quan đã hỗ trợ |
| Uniform scale primitive | Milestone cơ bản | Quy tắc text/dimension/lineweight được khai báo |
| Nonuniform scale arc/circle/block | Milestone nâng cao | Xử lý đổi loại entity, block semantics và báo tác động; chưa hỗ trợ thì chặn |
| Sửa SPLINE | Milestone nâng cao | Sửa canonical parameters hoặc nhận dạng edit theo quy tắc kiểm chứng |
| Sửa text | Theo capability | Nội dung/style/layout trong subset; không sửa outline để suy ngược chữ |
| Sửa DIMENSION/HATCH | Theo operation riêng | Giữ/rebuild association graph theo chức năng đã kiểm chứng |
| Sửa block definition/INSERT/ATTRIB | Theo operation riêng | Phân biệt phạm vi definition và occurrence, kiểm tra owner/reference graph |
| Thêm/xóa entity | Theo capability | Cập nhật handles, owners, tables, memberships và dependent objects |
| Đổi XREF/proxy/custom object | Chưa cam kết | Cần serializer và dependency handling phù hợp; strict chặn khi chưa có |

Ma trận là backlog khả năng, không phải tuyên bố toàn bộ đã được hỗ trợ ở phiên bản đầu.
Capability API phải trả trạng thái thực tế của từng operation, DWG version và entity family.

## 10. Không sửa raw records tùy ý

No-op có thể trả nguyên byte `original.dwg`; đây là bảo toàn bản gốc, không chứng minh writer hoạt động.
Đổi phiên bản DWG hoặc thay đổi bất kỳ dữ liệu nào đều không còn là no-op.
DWG có typed/relative handle references, object framing, object maps và CRC; container theo phiên bản còn có page maps/compression.
Nguồn nghiên cứu: [ODA Open Design Specification for DWG, §§2.13, 20, 23 và các chương container](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf).
Đây là đặc tả do ODA công bố, không phải đặc tả DWG chính thức của Autodesk; không suy ra mọi field đều đã được mô tả đầy đủ.
Suy luận kỹ thuật: đổi kích thước/địa chỉ một record hoặc remap handle có thể ảnh hưởng offsets, references, tables và checksums ở vị trí khác.
Vì vậy, lưu raw bytes của object chưa hiểu không bảo đảm có thể copy/patch nó vào file đã sửa một cách an toàn.
Strict writer chỉ xuất khi serialize và kiểm chứng được graph liên quan cùng container; thiếu khả năng thì trả `UNSAFE_NATIVE_REWRITE`.
Không có đường tắt “giữ unknown bytes nên round trip lossless”; preservation phải được chứng minh theo capability và corpus cụ thể.

## 11. Strict, downgrade và fidelity report

`strict` là mặc định cho semantic export: không bỏ entity, làm phẳng cấu trúc hay thay native type ngoài hợp đồng.
`downgrade` chỉ áp dụng các phép biến đổi được client yêu cầu rõ, chẳng hạn explode block hoặc text→outlines trong một export profile.
Downgrade không cho phép xuất file có cấu trúc hỏng hoặc references không hợp lệ.
Preflight report liệt kê entity IDs, tính năng thiếu, phép biến đổi đề xuất, mức mất semantics và điều kiện để tiếp tục.
Final report phân biệt `read`, `represented`, `preserved`, `editable`, `rebuilt`, `approximated`, `unsupported` và `missingDependency`.
Một entity được vẽ trên SVG không tự nhận trạng thái `preserved` hoặc `editable` trong DWG.
Báo số lượng theo entity type/layer/layout, IDs lỗi, nguồn length/area, tolerance và các giả định đơn vị.
Không gộp mọi khía cạnh thành một phần trăm “lossless” thiếu định nghĩa.

## 12. Subset parser và giới hạn thực thi

Python `xml.etree.ElementTree` chỉ xử lý XML structure; path grammar, geometry, transforms và style subset do dự án tự viết.
Mục tiêu đầu gồm `svg`, `g`, `defs`, `use` nội bộ, basic shapes, `path` và text đơn giản; phải công bố danh sách cụ thể theo release.
Path subset cần M/L/H/V/C/S/Q/T/A/Z, absolute/relative forms, repeated arguments và kiểm tra numeric syntax.
Style đầu gồm presentation attributes và inline properties trong allowlist; CSS cascade đầy đủ không nằm trong cam kết ban đầu.
Animation, script, foreignObject, external href, filters, masks và CSS ngoài subset trả lỗi khả năng rõ ràng khi ảnh hưởng kết quả.
Giới hạn XML depth, elements, path segments, số điểm, reference depth, runtime, memory và kích thước số; phát hiện vòng `<use>`.
Không chạy script, không fetch URL và không cho parser truy cập tài nguyên ngoài bundle; toàn bộ job chạy offline.

## 13. Kiểm chứng và điều kiện nghiệm thu

Corpus gồm primitive, bulge âm/dương, cung qua 0°, ellipse, rational spline, holes, nested blocks, arrays và transforms mirrored/nonuniform.
Thêm OCS lệch trục Z, elevation khác 0, đơn vị mm/inch/unitless, tọa độ lớn/nhỏ, layer hidden/frozen và GROUP giao nhau.
Text fixtures gồm Unicode tiếng Việt, font thiếu, alignment, overrides; dimension/hatch fixtures có liên kết và các trường hợp chưa hỗ trợ.
So sánh model trước/sau theo entity type, geometry, layer, membership, block definitions, instances, text và references; chỉ cho phép khác biệt được operation yêu cầu.
Tolerance dùng cả ngưỡng tuyệt đối theo đơn vị và tương đối theo kích thước hình học; profile phải nêu rõ ngưỡng cho từng phép đo.
Mục tiêu khởi điểm cho primitive có thể là `max(absTolerance, 1e-9 × characteristicSize)`; chỉ chốt sau khi đo corpus thực tế.
Spline/ellipse có error budget riêng cho tích phân và approximation; không dùng một ngưỡng render pixel để chứng minh độ chính xác hình học CAD.
No-op kiểm tra SHA-256 byte-identical; export có sửa phải ghi rồi đọc lại bằng reader tự viết và kiểm tra container/reference graph.
Reader và writer cùng sai có thể tự che lỗi; QA tương thích cần mở/kiểm tra file bằng ứng dụng CAD độc lập, không đưa thư viện đó vào runtime.
Kiểm thử âm gồm metadata cũ/mất, IDs trùng, references vòng/dangling, missing XREF, singular transform, XML/path lỗi, CRC/offset hỏng và resource exhaustion.
Mọi entity unsupported phải được đếm/báo; strict export không được thành công khi còn nguy cơ mất dữ liệu chưa xử lý.
Kiểm tra render thủ công/đối chiếu ảnh là bổ sung cho kiểm tra cấu trúc; hình giống nhau không đủ chứng minh semantics được giữ.
Chỉ công bố support matrix sau khi fixtures và corpus theo DWG version đạt các tiêu chí đã định; chưa đạt phải trả capability/error trung thực.
