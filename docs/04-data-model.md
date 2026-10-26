# Canonical CAD model và phép đo

Schema trong `contracts/` là draft v0.1, minh họa phần cốt lõi chứ chưa bao trùm binary layout mọi DWG. Mỗi release phải có coverage registry cho từng type/version/property. Không coi việc schema nhận một trường `nativeProperties` là đã có decoder/serializer cho nó.

## Các loại quan hệ cần giữ riêng

| Đối tượng | Dữ liệu cần có | Quy tắc |
|---|---|---|
| Drawing/version | source hash, magic version, engine/schema, unit, variables, extents, completeness | Version bất biến, không dùng filename làm identity |
| Layer | id/handle/name, flags, màu/linetype/lineweight, transparency/plot, source/XREF, viewport overrides | Đọc bảng layer kể cả không có entity dùng tới |
| Layer group/filter | kind, parent, explicit members hoặc filter expression/AST, evaluation support | Không giả định mọi filter có thể evaluate; nếu không hiểu thì lưu representation + warning |
| Native CAD GROUP | handle/name/description/selectable, ordered entity references | Membership graph, có thể overlap; không biến thành cây layer |
| Block definition | handle/name/base point, children, flags, associated layout, XREF info | Definition một lần, không cộng metrics definition như instance |
| INSERT occurrence | referenced block, insertion, rotation, scale XYZ, normal, arrays, attributes, instance path | Nhiều occurrence dùng chung definition; transform/identity tách biệt |
| Layout/viewport | model/paper space, bounds, scale, projection, layer overrides, clip | SVG 1 layout/view cụ thể; không trộn paper units vào model units |
| XREF | source path đã sanitize, bind/attach/overlay, namespace, dependencies/hash, resolution state | Không tự fetch network; missing không đồng nghĩa empty |
| Entity | native type/handle/owner/layer, geometry, style, links, XDATA, support | Unknown vẫn có inventory và vị trí source nếu xác định được |
| Resource | font/image/plot style/etc., digest, original ref, availability | Không âm thầm thay font/image mà không report |

Layer name chứa `|` có thể hỗ trợ UI grouping XREF, nhưng tên không thay thế quan hệ provenance thực từ DWG. Group UI theo prefix là view có `kind=ui-derived`, không ghi thành native GROUP nếu chưa có thao tác rõ.

## Identity và references

- ID canonical ổn định trong source version; handle hex lưu string giữ nguyên khả năng biểu diễn. Không dùng pointer/process object ID.
- `entityId` tham chiếu native definition; `occurrenceId` xác định một lần xuất hiện; `instancePath` chứa INSERT handles và array indices từ ngoài vào trong.
- Block entity có `declaredLayerId`; occurrence có `effectiveLayerId` sau inheritance layer 0/INSERT. Giữ cả hai để query/aggregate không hiểu nhầm.
- Style lưu giá trị declared (`ByLayer`, `ByBlock`, explicit) và resolved cho từng occurrence; không ghi resolved values đè inheritance khi round trip.
- XREF có namespace drawing riêng; same handle trong hai DWG không phải same entity.
- Owner, soft/hard pointers/ownership, reactors, extension dictionaries phải có edge typed; dangling edge là diagnostic, không im lặng xóa.

Autodesk mô tả handles, ownership, layer, layout và style inheritance trong [common entity codes](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-3610039E-27D1-4E23-B6D3-7E60B22BB5BD.htm). DXF reference giúp hiểu ngữ nghĩa, không phải đặc tả binary DWG.

## Hình học và tọa độ

Mỗi entity giữ tham số native trước tessellation: endpoints, center/radius/angles, vertices/bulge/width, ellipse major axis/ratio, spline degree/knots/control points/weights, elevation/extrusion/thickness. Angle API chuẩn dùng radians; nếu native encoding khác phải giữ source unit/conversion.

Giữ `nativeCoordinateSpace` (OCS/WCS tùy type), extrusion normal, transform vào WCS, unit và projection khai báo. Không ép mọi entity thành mặt phẳng XY. Tọa độ trong BLOCK là local definition; occurrence nhân các transform theo đúng thứ tự.

Vector cột và ma trận 4×4 row-major trong JSON là quy ước dự kiến: `world = M_parent × M_insert × M_ocs × local`. Mỗi ma trận luôn có convention; khi xuất SVG cần ma trận phẳng 3×3/affine tương ứng và inverse nếu khả nghịch. Mảng ví dụ phải gắn quy ước, không truyền 16 số vô nghĩa.

Tách WCS, UCS lưu trong drawing và view/projected coordinates. Không đổi geometry theo UCS đang dùng rồi quên lưu phép đổi. Transform singular bị từ chối khi cần inverse; nonuniform scale làm circle thành ellipse trong view nhưng metadata native vẫn giữ loại gốc.

OCS/WCS thay đổi theo entity; xem [Autodesk Object Coordinate Systems](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-D99F1509-E4E4-47A3-8691-92EA07DC88F5.htm).

## Metrics contract

Mỗi metric có `value` hoặc `null`, `unit`, `method`, `tolerance`, `status`, `coordinateSpace`, `reason` khi thiếu. `status`: exact/numerical/unsupported/undefined. `exact` nghĩa công thức analytic trong floating point, không phải số thực vô hạn độ chính xác.

| Type/metric | Phương pháp tự viết | Điều kiện / giới hạn |
|---|---|---|
| LINE length | Euclidean 3D norm | Tính sau transform nếu hỏi world occurrence |
| ARC length | radius × absolute sweep | Xử lý wrap, extrusion và hướng; world nonuniform cần ellipse integration |
| CIRCLE perimeter/area | 2πr / πr² | Chỉ circle trong hệ đo tương ứng |
| LWPOLYLINE | Segment lengths + bulge arcs | Closed flag, last segment, signed bulge, zero length và widths riêng |
| ELLIPSE / SPLINE | Adaptive numerical integration của norm derivative | Error estimate, max subdivisions và convergence status |
| Closed planar area | Signed line/curve integral, holes theo winding/containment | Self intersection policy phải công bố; không trả area “đúng” khi ambiguous |
| HATCH | Boundary area khi vòng biên decode đủ | Pattern stroke length không phải boundary perimeter |
| TEXT/DIMENSION/GROUP | Không có 1 length mặc định | Dimension geometric measurement khác displayed override; group aggregate cần policy |

API phân biệt `length3d` và `projectedLength`; area có plane/projection. Unitless giữ `drawing-unit` và không tự đoán mm. Khi client yêu cầu đổi sang mm/inch, phải có unit source đã biết hoặc calibration khai báo.

`tolerance` tính trong đơn vị trả về. Đề xuất primitive acceptance: `max(absTolerance, relativeTolerance × local geometric size)`; ngưỡng mặc định khởi điểm mm: 1e-6 mm và 1e-9 tương đối, phải hiệu chỉnh bằng corpus/ULP khi tọa độ lớn. Không lấy absolute world origin làm kích thước để nới sai số quá mức.

Aggregate phải khai báo:

- `counting=occurrences|definitions`, mặc định occurrences.
- `coordinateSpace=world|definition|projected`, projection/layout nếu cần.
- `includeHidden`, `includeFrozen`, XREF policy; trạng thái visibility có cả viewport overrides.
- `layerAttribution=effective|declared`; filter GROUP theo membership graph.
- `dedup=entity-occurrence` mặc định khi nhiều GROUP/layer view trùng; có thể yêu cầu multiset rõ.
- Trả `measuredCount`, `unsupportedCount`, `missingDependencyCount`, `complete`; tổng partial không mang nhãn đầy đủ.

Không trả zero cho unsupported curve/unknown entity. Khi group rỗng thật có thể trả sum=0, count=0, complete=true; khi không đọc được membership thì complete=false.

## Support và fidelity

Mỗi type/property có mức: `read`, `represented`, `measurable`, `editable`, `serializable`, `preservationVerified`; mỗi mức độc lập. Ví dụ đọc TEXT string thành công không đồng nghĩa render đúng SHX hoặc ghi MTEXT đầy đủ.

Inventory báo cả object phi đồ họa: số objects trong container, số decode, số unknown, invalid references, sections chưa hiểu. Unknown payload lưu làm diagnostic kèm offset/bit range/hash nếu xác định được; không bao giờ được xem như serializer đã giải quyết.

Fidelity report theo entity/object/property, có severity và action: fail, omit, approximate, preserve-verified, original-byte-copy. `complete=true` chỉ khi không còn vấn đề trái policy của operation. Preview partial có thể hợp lệ với report; strict modified DWG export không được âm thầm thành partial success.

Trong lượt này `examples/` chỉ chứa synthetic LINE/layer/GROUP để kiểm tra hợp đồng. Decoder thật, fixtures và full schema từng native entity được viết sau theo backlog.
