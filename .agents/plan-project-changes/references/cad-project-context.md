# Quy ước plan cho workspace CAD

Đọc khi task liên quan converter/viewer CAD. Kiểm tra lại code, `AGENTS.md` và quyết định người dùng hiện hành; đây không phải bảng trạng thái tự cập nhật hoặc ràng buộc cho mọi dự án.

## Các lựa chọn cần giữ nếu chưa được yêu cầu đổi

- Auth/file/job trong converter Python; không tự thêm `cad-api` Node service. CAD reader/converter là implementation gốc, không tự đưa CAD SDK/converter/cloud engine ngoài vào.
- MongoDB giữ account/session/record nhỏ/key; MinIO giữ nguồn/metadata/artifacts lớn. FE dùng presigned download; không chuyển geometry vào DB chỉ để dễ quản lý.
- Nguồn upload immutable. Rebuild file chạy version active; rebuild version chạy bản chọn, giữ job/key/settings theo contract. Link không version mở active, link explicit version mở đúng bản đó.
- Phân biệt formatForm/formatTo và codec/capability thật với proposal. Download DWG nguồn không phải export DWG đã chỉnh sửa.
- Những quy ước này không tự cho phép mutation dữ liệu người dùng trong một lượt chỉ lập plan.

## Những suy luận cần tránh

| Quan sát | Chưa chứng minh | Gate cần lập |
|---|---|---|
| Corpus tạo đủ artifact | Đủ layer/entity/đời DWG | Per-feature/version/ROI fidelity |
| PDF có danh sách OCG | Đủ Form/text/clip/content | Membership, visibility và nội dung thực |
| Layer xanh, Properties trắng | Mọi entity phải xanh | BYLAYER/BYBLOCK/override, resolved color, texture tint và highlight |
| Mesh/text được chọn | Picker/glyph/native anchor đúng | Click thật, identity và insertion/frame WCS |
| DWF/3D thấy hình | Full plot semantics/BRep/editing | Codec/profile riêng và independent checks |
| Header/enum/route có tên | Có codec/writer | Implementation, fixture và gate đọc/xuất |
| Cây có expand | Native GROUP hoặc child eye/zoom đủ | Quan hệ nguồn và thao tác theo stable ID |
| Một snapshot đúng | Export giữ curve/style/units | Semantic metadata và readback đúng scope |

## Dữ liệu cho plan fidelity

Thu hoặc đưa thành task chuẩn bị: file ID/version, source SHA, job/build/rebuild marker, artifact hash, layout/model/paper space, visibility, fonts/resources, units/camera/ROI và ảnh chuẩn. Cùng filename chưa chắc cùng bytes/layout. Không lưu thông tin đăng nhập hoặc URL ký sẵn.

Theo source handle + INSERT instancePath qua decoder → canonical scene → packet → renderer → picker/Properties → export. Phân biệt native layer/GROUP/filter, block definition/instance, XREF, PDF OCG, UI group và render batch; không suy native semantics từ màu.

Stroke/curve: phân biệt lineweight paper, polyline geometric width, extrusion và screen width; giữ analytic curve khi có, công bố tolerance/units/budget. Không chữa nét gãy bằng tăng segment toàn hệ thống hoặc vẽ bù theo ảnh.

Theme: phân biệt nền scene, giấy/backdrop và fill/mask thật; không xóa mọi đối tượng trắng/đen để làm ảnh sạch hơn.

## Kiểm chứng đúng quy mô

Unit/auth/storage không thay live viewer hoặc independent CAD/PDF rendering. Self-reader/writer roundtrip không chứng nhận interoperability. Khi cần tái hiện visual/interaction, dùng skill browser áp dụng nếu có; không báo audit code là đã tái hiện.

Shared reader/geometry cần feature/corpus regression; label/docs không cần convert lại corpus lớn. Với tiled display, gate gồm RAM/GPU, unload/reload, visibility/cache/revision và không xuất viewport thiếu tile như toàn bộ bản vẽ.

Tìm trạng thái hiện hành qua `cad-native-converter/docs/README.md` và `IMPLEMENTATION_STATUS.md`; `docs/finish/` là bằng chứng lịch sử có scope. Không nhúng số pass hoặc danh sách task hiện tại thành sự thật cố định trong skill.
