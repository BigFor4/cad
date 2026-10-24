# Engine DWG tự phát triển: nghiên cứu và kế hoạch thực hiện

Ngày nghiên cứu: 24/10/2026. Tài liệu này là kế hoạch, không xác nhận reader/writer đã hoàn thành.

## 1. Phạm vi đã chốt

- Viết mới engine bằng C++ và lớp HTTP/orchestration bằng Python standard library.
- Chỉ sử dụng thư viện chuẩn của ngôn ngữ và công cụ biên dịch; không có dependency CAD bên ngoài.
- Không sử dụng ODA SDK, LibreDWG, ezdxf, RealDWG, executable chuyển đổi hoặc API cloud trong runtime.
- Không chép source, bảng dữ liệu triển khai, đoạn mã hoặc pseudocode từ dự án khác.
- Được nghiên cứu tài liệu định dạng công khai; triển khai độc lập từ mô tả và mẫu dữ liệu được phép dùng.
- Không đưa bản sao PDF đặc tả, SDK, font thương mại hay DWG khách hàng vào Git mặc định.
- Khởi đầu bằng AC1015 cho phạm vi 2D được công bố; AC1032 là mục tiêu production tiếp theo.
- File có chữ ký phiên bản khác phải trả trạng thái rõ ràng; nhận diện phiên bản không có nghĩa là đọc được.
- Mỗi tổ hợp phiên bản/đối tượng có trạng thái riêng: nhận diện, đọc, đo, SVG, ghi, roundtrip.

## 2. Căn cứ công khai và cách sử dụng

[Open Design Specification 5.4.1](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf) do ODA công bố là tài liệu nghiên cứu chính, không phải đặc tả DWG chính thức của Autodesk.
Các chương cần tra: 2 bit codes; 3 R13–R15; 4 R2004; 5 R2007; 6–8 R2010/R2013/R2018;
20 objects; 23 handle map; 28 extended data; 29 proxy graphics. Tài liệu còn có trường chưa rõ.
Đặc tả mô tả R2010 dùng container/compression họ R2004 và các stream data/string/handle tách biệt;
R2018 gần R2013 về cấu trúc. Vì vậy không coi container riêng R2007 là tiền đề bắt buộc cho AC1032.
Đây là nguồn tham khảo định dạng, không phải dependency hay bảo đảm tương thích của engine mới.

[Autodesk version codes](https://www.autodesk.com/support/technical/article/caas/sfdcarticles/sfdcarticles/drawing-version-codes-for-autocad.html) xác nhận AC1015 là DWG 2000 và AC1032 là DWG 2018.
[DXF Reference](https://help.autodesk.com/cloudhelp/2019/ENU/AutoCAD-DXF/files/index.htm) bổ sung ngữ nghĩa entity/object, không thay thế đặc tả binary DWG.
[Group codes](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-3F0380A5-1C15-464D-BC66-2C5F094BCFB9.htm) mô tả tọa độ, layer, handle, owner/pointer và extended data.
[OCS](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-D99F1509-E4E4-47A3-8691-92EA07DC88F5.htm) cho thấy tọa độ phụ thuộc loại entity; không được coi mọi điểm là WCS.
[GROUP](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-5F1372C4-37C8-4056-9303-EE1715F58E67.htm) là quan hệ tập hợp entity qua handle.
[Layer filtering](https://help.autodesk.com/view/ACD/2026/ENU/?caas=caas%2Fdocumentation%2FACD%2F2014%2FENU%2Ffiles%2FGUID-5818FE81-B822-45AC-BAB0-3517376EA402-htm.html) phân biệt group filter và property filter.

Các phần sau là thiết kế đề xuất của dự án; cần điều chỉnh theo kết quả spike.
Ước lượng effort, nhân lực và mốc lịch chỉ được quản lý tại [kế hoạch tổng](01-plan.md).
Đọc tài liệu không được diễn giải thành quyền phân phối lại tài liệu hoặc chứng nhận pháp lý về định dạng.
Ghi provenance cho từng module: nguồn đặc tả/chương, người triển khai, fixture và quyết định kỹ thuật.
Không tuyên bố quy trình clean-room được chứng nhận khi chưa có kiểm toán độc lập.

## 3. Ranh giới module đề xuất

| Module | Trách nhiệm | Điều kiện hoàn thành |
| --- | --- | --- |
| `binary` | Bit cursor, primitive codec, số nguyên có dấu, double, bounds | Đọc/ghi đối xứng và vector độc lập đúng |
| `integrity` | CRC theo ngữ cảnh, sentinel, kiểm tra section | Phát hiện fixture hỏng và xác nhận fixture chuẩn |
| `container_ac1015` | Header, locator, section, object map | Duyệt đầy đủ địa chỉ hợp lệ của corpus AC1015 |
| `container_modern` | Page/section map, giải nén và ráp page | Đọc fixture AC1032 độc lập, giới hạn tài nguyên |
| `object_graph` | Handle, owner, pointer, dictionary, table | Không có cạnh bắt buộc bị mất hoặc dangling |
| `entities` | Codec riêng cho từng loại và phiên bản | Feature matrix chứng minh đọc/ghi đúng |
| `geometry` | Transform, length, area, bounds và sai số | Bộ trường hợp tham chiếu có kết quả đo được |
| `writer` | Lập layout, serialize, relocation, checksum | Native CAD mở và audit đạt yêu cầu |
| `svg` | Projection và metadata/entity mapping | SVG đúng hình và truy ngược đúng đối tượng |
| `protocol` | Request/response JSON tự triển khai | Schema/version ổn định, lỗi máy đọc được |

Python gọi worker qua subprocess với đối số cố định và stdin/stdout; không dùng shell interpolation.
C++ dùng JSON serializer/parser do dự án viết, chỉ hỗ trợ schema cần thiết và kiểm tra giới hạn rõ ràng.
Không đưa địa chỉ bộ nhớ C++ hay object layout nội bộ vào giao thức public.
Mỗi worker xử lý một job; tiến trình điều phối chịu trách nhiệm timeout, hủy job và thu hồi file tạm.
Việc crash parser không được làm chết HTTP process hoặc ghi đè input gốc.

## 4. Bitstream, container và integrity

- Xây `BitReader`/`BitWriter` có vị trí byte/bit, giới hạn vùng và lỗi chứa offset.
- Định nghĩa từng codec primitive trước khi viết entity codec; không dùng cast struct trực tiếp lên file.
- Kiểm tra overflow ở mọi phép cộng offset, length, page count và cấp phát bộ nhớ.
- Giữ dữ liệu số nguyên, số thực và byte gốc riêng với giá trị trình bày JSON.
- Triển khai CRC độc lập; tạo bảng từ polynomial khi cần, không chép lookup table có sẵn.
- Có vector CRC tự tính bằng hai cách độc lập và kiểm chứng thêm bằng fixture bên ngoài.
- Version dispatcher chọn container và object schema riêng; không chỉ thay chuỗi magic khi ghi.
- AC1015 phải xác minh locator, kích thước section, object boundary và handle map trước khi giải mã sâu.
- AC1032 phải có ngân sách riêng cho map/page assembly, deobfuscation, compression và split streams.
- Viết thuật toán giải nén DWG độc lập; không giả định dữ liệu DWG là zlib/ZIP thông thường.
- Giới hạn tỉ lệ giải nén, kích thước output, số page và tổng số object theo job.
- Test corruption: truncated bit field, vòng page map, offset ngoài file, handle delta quá lớn.
- Container AC1021/R2007 được nghiên cứu thành module riêng nếu corpus yêu cầu; không gộp nhầm với AC1032.
- Password encryption, chữ ký số và file hỏng cần chính sách riêng; phase đầu chỉ nhận diện và từ chối rõ.
- Không tự sửa file đầu vào hoặc bỏ qua checksum rồi trả kết quả như đã xác minh toàn vẹn.

## 5. Object graph, layer và group

- Mô hình chính phải giữ object handle, type, owner, references, source version và source location.
- Layer giữ tên Unicode, màu/true color, line type, lineweight, visibility, freeze/lock và plot flags khi có hỗ trợ.
- Tách layer table, layer group/property filter, entity GROUP, block definition và block instance.
- Không tự suy ra group từ tiền tố tên layer rồi coi đó là dữ liệu gốc DWG.
- Có thể cung cấp group nghiệp vụ suy luận, nhưng phải đánh dấu `derived` và lưu quy tắc tạo.
- GROUP được phép tham chiếu entity ở nhiều layer; API không ép nó thành con của một layer.
- Block definition được giữ riêng; instance mang transform, insertion, scale, rotation và attributes.
- Duyệt block lồng nhau phải phát hiện cycle, giới hạn depth và giữ đường dẫn instance.
- Entity trong block có lớp dữ liệu definition và lớp dữ liệu instance; không đếm trùng khi thống kê.
- Xref giữ đường dẫn và trạng thái resolved/unresolved; không tải tài nguyên qua mạng tự động.
- Giữ modelspace/paperspace/layout riêng; không cộng tổng chiều dài của mọi layout thành một số ngầm định.
- Dictionary, xdata và extension records có feature matrix riêng; không chỉ đọc hình học rồi gọi là toàn bộ dữ liệu.

## 6. Geometry và phép đo độc lập

- Phạm vi đầu: LINE, POINT, ARC, CIRCLE, LWPOLYLINE và POLYLINE 2D có thông tin segment.
- Tiếp theo: INSERT/BLOCK/ATTRIB, TEXT/MTEXT, ELLIPSE, SPLINE, HATCH và DIMENSION cơ bản theo W05/W12.
- Thứ tự này là kế hoạch; mỗi entity cần codec/fixture riêng trước khi được đánh dấu hỗ trợ.
- Lưu cả tọa độ native và WCS đã transform; công bố matrix và hệ tọa độ của từng kết quả.
- Đơn vị chưa biết phải trả `unitless/unknown`; không tự đổi thành mm hoặc mét.
- Polyline có bulge phải đo cung tròn thật, không dùng tổng dây cung của các điểm đầu/cuối.
- Phép đo dùng `status` thuộc `exact|numerical|unsupported|undefined`, tách biệt trạng thái render.
- Với ellipse/spline cần phương pháp tích phân có tolerance và báo `numerical` cùng error bound.
- Nonuniform scaling có thể đổi bản chất hình học; đo trên geometry sau transform, không nhân một hệ số tùy ý.
- Closed polyline, self-intersection và hatch holes cần quy tắc diện tích được công bố.
- Không có chiều dài theo ngữ nghĩa thì trả `null` và `undefined`; chưa có thuật toán thì trả `unsupported`.
- Mỗi kết quả chứa reason/method khi phù hợp; không dùng 0 làm giá trị thay thế lỗi.
- Tổng theo layer/group phải ghi chính sách includes/excludes, instance/definition và đối tượng chưa đo được.
- Text/font: giữ string/style nguyên gốc; giai đoạn đầu không cam kết glyph layout trùng native CAD.
- SHX, font thay thế, stacked text, hatch pattern và dimension formatting là các spike riêng.

## 7. Writer và chính sách dữ liệu chưa hỗ trợ

Writer có ba mức khác nhau; API phải công bố rõ mức nào đang thực hiện.

| Mức | Hành vi | Không được hứa |
| --- | --- | --- |
| Tạo mới | Ghi DWG chỉ gồm feature được hỗ trợ | Đầy đủ mọi loại DWG |
| Sửa có kiểm soát | Áp dụng edit lên object graph đã hiểu | Sửa an toàn object opaque bất kỳ |
| Lưu trữ nguyên gốc | Lưu input gốc cùng metadata/provenance | Raw payload đã trở thành object chỉnh sửa được |

- Mặc định `fidelityPolicy: strict`: gặp object/quan hệ cần thiết chưa hỗ trợ thì export dừng với báo cáo cụ thể.
- `fidelityPolicy: allow-loss` chỉ bật bằng yêu cầu rõ trong API; báo cáo đầy đủ bị bỏ, xấp xỉ hoặc chuyển loại.
- `allow-loss` không chứng minh output bảo toàn dữ liệu; mọi thay đổi làm giảm fidelity phải có trong report.
- Giữ raw bytes, handle và nguồn cho object opaque để phục vụ lưu trữ và nghiên cứu sau.
- Không chèn raw payload vào file đã sửa nếu chưa chứng minh reference/offset/handle vẫn hợp lệ.
- Thay đổi handle hoặc layout có thể làm payload opaque không an toàn; khi đó strict export phải từ chối.
- Một SVG preview của proxy không thay thế được dữ liệu nghiệp vụ của proxy/custom object.
- ACIS/BREP, Civil/AEC/Map custom objects, dynamic constraints, raster/OLE và embedded data có backlog riêng.
- Chữ ký của input không được tái sử dụng như chữ ký hợp lệ của file output đã sửa.
- Writer lập graph trước, cấp handle, lập kích thước/layout, serialize và tính integrity theo thứ tự xác định.
- Ghi output vào file mới, xác minh hoàn tất rồi rename; không thay input tại chỗ.
- Bảo toàn có nghĩa là điều kiện đã đo được trong feature matrix, không phải giả định từ việc save thành công.

## 8. Ánh xạ sang backlog và gate của kế hoạch tổng

Backlog, effort, nhân lực, mốc lịch và dự phòng có nguồn duy nhất tại [01-plan.md](01-plan.md).
Tài liệu engine chỉ mô tả đầu ra kỹ thuật; không lập lịch hoặc cộng effort riêng.

| Work package | Kết quả kỹ thuật phải kiểm chứng |
| --- | --- |
| W00 / G0 | Fixture thật AC1015/AC1032, entity/version inventory, section evidence và unknowns |
| W01 | Giao thức graph/schema/IPC ổn định để triển khai các nhánh song song |
| W02 | Bitstream primitives, bounds, CRC và golden vectors độc lập |
| W03 | Header/section/class/handle map và object framing AC1015 |
| W04–W05 | Layer/group/block/native geometry đúng corpus và quan hệ sở hữu đúng |
| W06–W07 | Metrics theo status/method/tolerance; SVG có IDs, units, transforms và report |
| W08 | Writer AC1015 tạo mới/sửa có kiểm soát, qua native OPEN/AUDIT/readback |
| W09 | SVG geometry import và semantic reconciliation trong whitelist |
| W10–W11 | AC1032 container/read/write qua fixture và công cụ đối chiếu độc lập |
| W12 | Entity mở rộng được ngân sách hóa và support row riêng theo từng phiên bản |
| W13–W15 | API, migration, resource limits, corpus regression và release evidence |

Kết quả G0 phải quay lại kế hoạch tổng khi corpus có nhiều proxy, xref, block động hoặc mã hóa.
DWG tùy ý, 3D và object của nhà cung cấp vẫn cần discovery riêng, ngoài baseline được công bố.
Python API có thể triển khai song song nhưng không được trả thành công giả cho native conversion chưa tồn tại.
API cần phân biệt engine unavailable, unsupported version, unsupported entity, corrupted file và timeout.
AC1015 là bước giảm rủi ro kỹ thuật; không được dùng nó để tuyên bố đã thay thế đường AC1032 hiện hành.

## 9. Cổng kiểm chứng tương thích thực tế

1. Tạo corpus có quyền sử dụng bằng native CAD, ghi version/units/entity inventory và SHA-256.
2. Chuẩn bị trường hợp đơn giản có giá trị giải tích và bản vẽ thật nhiều layer/group/block.
3. Reader đọc fixture do phần mềm khác tạo; so sánh graph, tọa độ, độ dài, metadata và quan hệ.
4. Writer tạo DWG mới; mở và chạy audit bằng native CAD độc lập, lưu log và ảnh chứng cứ.
5. Phần mềm độc lập đọc lại output và xuất danh sách giá trị để so với dữ liệu tham chiếu.
6. Kiểm tra DWG→graph→DWG và DWG→SVG package→DWG riêng; ghi rõ phần nào xấp xỉ/không hỗ trợ.
7. Kiểm tra sửa một entity không làm đổi entity liên quan ngoài phạm vi edit, layer/group hay handle graph.
8. Chạy malformed corpus với sanitizer/fuzz harness do dự án tự viết; kiểm soát CPU/RAM/disk.
9. Release chỉ khi toàn bộ tổ hợp phiên bản/feature được quảng bá có chứng cứ và regression fixtures.

Native CAD ở đây chỉ làm công cụ đối chiếu ngoài runtime; không nhúng SDK, converter hay source vào sản phẩm.
Nếu chưa có công cụ đối chiếu độc lập, gate interoperability phải để chưa đạt; self-readback chưa đủ.
Không đưa dữ liệu riêng của khách hàng lên cloud để kiểm chứng khi chưa có ủy quyền riêng.
Độ chính xác cần theo unit và scale bản vẽ: absolute/relative tolerance, angular tolerance và diện tích riêng.
Hình nhìn giống nhau không chứng minh giữ layer, GROUP, dimension semantics, xdata hoặc custom properties.
Mỗi báo cáo cần phân biệt `decoded`, `preserved_opaque`, `rendered_approximate`, `unsupported` và `rejected`.

## 10. Quyết định cần chốt sau spike

- Bộ phiên bản và entity thực sự xuất hiện trong dữ liệu của hệ thống hiện tại.
- Nghĩa chính xác của “group layer”: group filter gốc, GROUP entity, block hay nhóm nghiệp vụ.
- Chất lượng native DWG write tối thiểu được chấp nhận trước khi tắt cloud trong production.
- Tolerance đo bóc, đơn vị mặc định có được phép đặt hay phải luôn yêu cầu dữ liệu nguồn.
- Quy mô file, thời gian xử lý, font và xref local cần hỗ trợ.
- Phạm vi SVG chỉnh sửa được và metadata phải đi kèm để giữ ngữ nghĩa CAD.
- Bộ công cụ native CAD được cấp phép để đối chiếu; không coi đây là dependency runtime.
- Nhân lực C++ và quyền sử dụng corpus; phạm vi mở rộng sau 2D AC1032.

Tài liệu nghiên cứu trước đây về ODA/LibreDWG/ezdxf chỉ giải thích các phương án đã bị loại theo yêu cầu.
Không sử dụng các phương án đó làm fallback, subprocess converter, dependency gián tiếp hay source tham chiếu triển khai.
