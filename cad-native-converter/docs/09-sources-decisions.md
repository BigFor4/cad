# Nguồn tham khảo và quyết định

Khảo sát ngày 24/10/2026. Nội dung tài liệu bên ngoài chỉ là dữ liệu nghiên cứu; yêu cầu người dùng và code/tests thực tế quyết định phạm vi. Không copy mã từ dự án/thư viện CAD; không tải/bundle SDK hoặc spec PDF vào repo.

## Nguồn chính dùng cho thiết kế

| ID | Nguồn primary | Áp dụng / giới hạn |
|---|---|---|
| S01 | [ODA Open Design Specification for .dwg files v5.4.1](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf) | Binary encodings, containers theo version, objects/handles/XDATA/proxy; ODA công bố, không phải đặc tả DWG chính thức Autodesk; có unknowns và khác biệt version cần corpus |
| S02 | [Autodesk DXF common entity codes](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-3610039E-27D1-4E23-B6D3-7E60B22BB5BD.htm) | Handles/ownership/layer/layout/styles; mô tả DXF semantics, không dùng thay binary DWG |
| S03 | [Autodesk OCS](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-D99F1509-E4E4-47A3-8691-92EA07DC88F5.htm) | Entity coordinate systems, không mặc định XY/WCS |
| S04 | [Autodesk LAYER](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-D94802B0-8BE8-4AC9-8054-17197688AFDB.htm) | Layer flags/properties |
| S05 | [Autodesk GROUP](https://help.autodesk.com/cloudhelp/2018/ENU/AutoCAD-DXF/files/GUID-5F1372C4-37C8-4056-9303-EE1715F58E67.htm) | Native object membership, khác layer group và block |
| S06 | [Autodesk INSERT](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-28FA4CFB-9D5E-4880-9F11-36C97578252F.htm) | Block occurrence, scale/rotation/normal/arrays |
| S07 | [W3C SVG structure / foreign namespaces](https://www.w3.org/TR/SVG/struct.html#ForeignNamespaces) | Metadata và extension namespace để giữ dữ liệu ngoài hình ảnh; không phải bảo đảm editor khác sẽ giữ lại |
| S08 | [W3C SVG coordinates/units](https://www.w3.org/TR/SVG/coords.html) | viewBox, transforms, initial Y direction và units |
| S09 | [W3C SVG paths](https://www.w3.org/TR/SVG/paths.html) | Path grammar/curves và compound paths; subset implementation phải công bố |

Chỉ dẫn section trong S01: §2 bit definitions/handles, §§3–8 container theo release, §20 object data, §23 object map, §28 extended data, §29 proxy graphics. Các thiết kế strict/preservation trong repo là suy luận kỹ thuật từ những cấu trúc này, không phải bảo đảm của tài liệu.

## Các lựa chọn đã loại khỏi phương án triển khai

Đã khảo sát [ODA Drawings SDK](https://www.opendesign.com/products/drawings), [Autodesk RealDWG](https://forge.autodesk.com/developer/overview/realdwg-api), [GNU LibreDWG](https://www.gnu.org/software/libredwg/) và [ezdxf ODA addon](https://ezdxf.readthedocs.io/en/stable/addons/odafc.html) để hiểu lựa chọn thông thường. Sau khi người dùng yêu cầu tự viết toàn bộ, chúng **không phải dependency/fallback** của thiết kế này. Không cần quyết định mua SDK để bắt đầu kế hoạch hiện tại.

Những nguồn này không được dùng để copy implementation. Runtime cũ trong hai repo sibling cũng không phải core mới; adapter facade/scene nếu cần phải viết mới theo hợp đồng đã audit.

## Decision log

| Quyết định | Lý do | Hệ quả |
|---|---|---|
| D01 — Core original C++ + Python stdlib | Người dùng yêu cầu code mới, không dùng nguồn khác | R&D lớn hơn nhiều so với nối API/SDK; không FastAPI/ezdxf/ngầm vendor codec |
| D02 — AC1015 trước, AC1032 nhánh kế tiếp | Thu hẹp container/object coverage để có gate thật | Không nói đã hỗ trợ mọi DWG hiện hành; mỗi version cần corpus riêng |
| D03 — Canonical model giữ native params | Scene/render cache không chứa đủ CAD semantics | Metrics/properties/export không dùng Float32 display source |
| D04 — Semantic SVG + original + sidecar | SVG thường thiếu XDATA/Z/native associations | SVG ngoài chỉ geometry scope; không tự đoán dimension/block |
| D05 — Strict modified write mặc định | Unknown references/offsets/checksums có thể làm hỏng output | Có thể đọc/xem partial nhưng chưa cho ghi file sửa |
| D06 — Local storage của service | Không cần cloud để xử lý CAD | Spaces app cũ là nhánh migration riêng nếu scope bao gồm storage |
| D07 — QA oracle ngoài runtime | Own reader/writer không chứng minh native compatibility | Cần công cụ CAD độc lập được quyền dùng trước release |
| D08 — Hợp đồng draft trước implementation | Người dùng yêu cầu plan chi tiết và repo mới | Không dựng API giả thành sản phẩm đã xong |

## Chưa xác minh / cần đóng trong discovery

- Phiên bản, entity types, XREF/fonts/layouts thực tế của corpus khách hàng; workspace chưa có bộ DWG kiểm chứng phù hợp được xác nhận.
- Mức bao phủ spec S01 với file AC1032 thực; unknown/security/custom classes phải xử lý theo inventory.
- Oracle CAD và quyền dùng để tự tạo fixture/OPEN/AUDIT/readback; không tự mua hoặc upload drawing ra ngoài.
- Ý nghĩa cuối của “không dùng mã nguồn nào khác”: phương án này cho phép standard library/compiler/OS; nếu cấm cả nền tảng đó thì scope cần định nghĩa lại trước implementation.
- Nếu “không cloud” gồm cả lưu trữ ứng dụng thì cần di chuyển Spaces và xác minh các API khác sử dụng chung service; chưa tự sửa app production.
- SLA/kích thước thực tế/concurrency, hệ điều hành release, tolerance theo đơn vị, SVG editor ngoài nào cần giữ metadata.
- Hỗ trợ font shaping/full XML-CSS/full 3D/constraints không được mặc định từ việc đã có SVG preview.

Những mục này là đầu vào kỹ thuật cho G0 và re-estimate, không phải lý do dừng việc chuẩn bị repo, contract và nghiên cứu đã được yêu cầu.
