# Plan 22 — sửa sai khác hiển thị ECS theo layer và entity

Ngày 25/10/2026, Asia/Bangkok. Trạng thái: **đã triển khai đợt sửa display và kiểm tra live;
các gate fidelity đầy đủ vẫn mở**. Kết quả có phạm vi ở
[báo cáo đợt sửa](finish/2026-10-25-ecs-display.md). Đây là đầu việc ưu tiên
theo yêu cầu mới nhất; bổ sung N02/N03 của [checklist](IMPLEMENTATION_STATUS.md)
và các plan [17](17-fidelity-threejsview-and-api-plan.md),
[18](18-live-fidelity-and-snap-test-plan.md), [19](19-viewport-input-and-format-pair-plan.md).

## 1. Phạm vi và dữ liệu tham chiếu

File trên ảnh: `ECS Symbols & Layers-init.dwg`. Sáu ảnh người dùng gửi trong chat
được ký hiệu I1–I6 theo thứ tự gửi, không coi chúng là các file đã được lưu trong repo.

| Vùng | Ảnh web | Ảnh AutoCAD | Nội dung đối chiếu |
|---|---|---|---|
| R01 | I1 | I2 | Bảng outlet: ASE/EWIS/AC/PUMP/UC và security outlets |
| R02 | I3 | I4 | SMALL REV / TRIANGLE FOR / PAPERSPACE, vòng tròn và tam giác |
| R03 | I3, I6 | I4, I5 | Circuit ID, leader, mũi tên và dimension |
| R04 | I6 | I5 | Máng cáp tím/xanh; đường cáp có T/P/C/LV/ELV/HV/U/EX |

Các cặp ảnh khác camera, zoom và vùng crop. Chưa xác nhận source SHA, layout,
trạng thái layer hay job/version của các ảnh. Không kết luận text sai chiều cao
chỉ từ số pixel và không coi mọi nét thiếu đều là layer bị mất.

SHA ECS trong evidence ngày 24/10 là
`0e66cbf4795b2c76e4448c47baf4896242fa88ededd351bef2b7e1f532cbf70c`;
handle MTEXT lịch sử là `22453`. Chỉ dùng các giá trị này sau khi kiểm lại file/job
hiện tại; evidence cũ không chứng minh ảnh mới có cùng revision.

## 2. Sai khác và mức xác nhận

| Nhóm | Quan sát từ ảnh | Bằng chứng code / phần phải xác minh |
|---|---|---|
| Font | Web có chữ serif; AutoCAD dùng sans-serif, kể cả tiêu đề đậm | `text_layout.py` tính metrics theo font đã resolve; `public/cad-native/threejsview.mjs:createView` đặt trực tiếp `ctx.font`. Hàm này chưa chờ tải font. Cần ghi font thực được browser dùng và kiểm tra cả chuỗi loader trước khi chốt nguyên nhân |
| Linetype | Đường đứt/chấm và chữ trên đường cáp thành đường liền | `createView` dùng `LineBasicMaterial`; chưa diễn giải dash/gap/text pattern trong nhánh này |
| Hatch | Máng cáp còn đường bao, thiếu vạch ngang/chéo bên trong | `cad_native/hatch.py` đọc boundary/pattern, nhưng `scene.py:primitive` chưa có nhánh HATCH cho pipeline CADVIEW |
| Leader/dimension | Một số nét dẫn, mũi tên, chữ kích thước/ký hiệu chưa thấy ở web | Phải đối chiếu cùng ROI/camera/layer rồi truy handle qua decoder → occurrence → scene → CADVIEW → FE. Chưa quy kết mọi trường hợp cho decoder |
| Style/visibility | Màu cơ bản vẫn có nhưng chưa đủ bằng chứng về toàn bộ style | Kiểm tra entity/layer/block inheritance, linetypeScale, lineweight, draw order, clipping và model/layout |

Không sửa toàn bộ bản vẽ bằng một font hoặc pattern cố định theo ảnh mẫu. Giữ
nguyên source; không dùng CAD SDK, executable chuyển đổi hay dịch vụ conversion ngoài.

## 3. Backlog và điều kiện đóng

### L00 — đăng ký baseline và inventory

- [ ] Xác nhận URL, owner session được phép, drawing ID, job ID, source SHA và converter build.
- [ ] Chọn đúng model/layout, units, layer on/off/frozen và chế độ lineweight/plot.
- [ ] Ghi bounds WCS, camera, viewport size và phép đăng ký ảnh cho R01–R04.
- [ ] Lập danh sách source handle + instance path + layer + entity type cho mỗi lỗi.
- [ ] Đếm read/partial/unsupported/converted/rendered theo layer và loại entity.

Đóng khi mỗi vùng có cùng source/revision và cùng mapping, hoặc ghi rõ phần
reference chưa có. Bản vẽ, ảnh lớn và geometry đầy đủ ở `out/` đã ignore;
`docs/validation/` chỉ lưu counters, hash, mapping và kết luận nhỏ.

### L01 — font và layout chữ (ưu tiên sửa đầu tiên sau L00)

- [ ] Theo dấu STYLE/font filename, bold/italic, MTEXT overrides đến từng text run.
- [ ] Dùng chung font mapping/assets/hash giữa backend Linux và frontend; không
  dựa vào font cài ngẫu nhiên trên máy. Ghi rõ font thay thế và font thiếu.
- [x] Chờ tải font được packet sử dụng trước khi vẽ canvas; sửa ánh xạ LiberationSans sang font asset FE. Đã kiểm tra reload live.
- [ ] Kiểm tra width factor, tracking, attachment/alignment, rotation, extrusion,
  insertion point, inline formatting và khoảng cách dòng.
- [ ] So sánh R01 và R02 ở cùng mapping; giữ tiêu đề ba dòng như ảnh chuẩn.

Đóng khi kiểu chữ, weight, xuống dòng và vị trí khớp reference trong tolerance
đã ghi cho từng ROI. Microsoft Arial và Liberation có extents khác nhau; không
đánh dấu tương đương tuyệt đối chỉ vì font mang nhãn tương thích.

### L02 — linetype đơn giản và phức hợp

- [ ] Resolve bảng LTYPE cùng BYLAYER/BYBLOCK, override entity và block lồng.
- [ ] Dựng dash/gap/dot với scale, phase và chu kỳ liên tục theo policy CAD.
- [ ] Hỗ trợ chữ/shape của complex linetype, gồm offset, xoay và text style.
- [ ] Kiểm tra polyline, cung, mirror/nonuniform transform và model/paper scale
  trong phạm vi dữ liệu header/layout đã đọc được; báo unsupported phần còn thiếu.
- [ ] Đối chiếu T/P/C/LV/ELV/HV/U/EX, catenary và circuit lines ở R03/R04.

Đóng khi pattern có đúng thứ tự, nhịp, vị trí và orientation trên fixture thật.
Không áp pattern bằng screen pixels làm thay đổi tỷ lệ khi zoom. Hình học dash
và glyph trang trí không được cộng vào native length hoặc tạo snap giả.

### L03 — hatch

- [x] Đưa boundary/pattern từ decoder vào shared scene và CADVIEW.
- [ ] Dựng pattern angle/scale/base/offset/dashes, clipping trong biên và islands/holes.
- [ ] Kiểm tra OCS/WCS, block transforms và mirrored instances.
- [ ] Kiểm tra solid fill, boundary cong và độ kín; gradient/biến thể chưa hỗ trợ
  phải có omission rõ, không tự chuyển thành pattern khác.
- [x] Giới hạn số nét/tessellation; báo vượt budget, batch các đoạn hatch trong CADVIEW.
- [ ] Đối chiếu các máng cáp ngang, đứng và nghiêng màu tím/xanh ở R04.

Đóng khi có đủ pattern cần thiết, không tràn biên/lấp lỗ, giữ layer/handle identity
và visibility. Pattern hiển thị không làm thay đổi metric hình học gốc.

### L04 — leader, dimension và ký hiệu thiếu

- [ ] Phân loại từng lỗi thuộc decoder, block expansion, scene primitive, packet,
  renderer hay visibility/clipping sau khi đã xác nhận L00.
- [ ] Kiểm tra anonymous dimension blocks, leader vertices, arrowhead blocks,
  dimension style/text và block transform; không vẽ lại bằng tọa độ lấy từ ảnh.
- [ ] Bổ sung các primitive/descriptor còn thiếu trong phạm vi đã xác minh.
- [ ] Ghi unsupported/partial theo handle, layer và lý do trong fidelity report.

Đóng khi các ký hiệu được chọn ở R02/R03 có đủ nét, đầu mũi tên, text, vị trí
và hướng; không nhân đôi occurrence hoặc làm mất hình học đang đúng.

### L05 — kết quả mới, live QA và hồi quy

- [x] Reconvert tường minh: theo yêu cầu cập nhật sau, rebuild giữ job ID và key MinIO hiện có,
  cập nhật build/profile, giữ source/version/settings. Cache export được invalidation;
  xem [F17–F18](finish/2026-10-25-versions-exports.md). Không tạo upload version khi rebuild.
- [ ] Lưu source SHA, build/profile version, artifact key/hash, font hashes và
  identity của job mới trong evidence.
- [ ] Mở lại từ thư viện và sau reload; chụp R01–R04 khi fonts/geometry tải xong.
- [ ] So sánh overlay cùng camera, tách khác biệt geometry/font khỏi nền và UI.
- [ ] Click thực từng entity, bật/tắt layer, thử snap, edit và export SVG/DXF/CADVIEW.
- [ ] Đo thời gian convert/memory, dung lượng packet, frame time trên file ECS.

Chỉ đóng plan khi tất cả gate L00–L05 có code + regression + evidence độc lập
đúng vùng. Test ứng dụng/auth xanh không chứng nhận fidelity CAD; self-roundtrip
không thay thế kiểm chứng AutoCAD. Mọi giới hạn còn lại phải được công bố.

## 4. Thứ tự thực hiện và trạng thái

**L00 → L01 → L02 → L03 → L04 → L05.** Các điều kiện đóng toàn phần trên là mục tiêu.
Hiện tất cả L00–L05 còn mở; phần triển khai đợt đầu có báo cáo riêng. Đánh dấu từng hạng mục
dựa trên bằng chứng mới; khi hoàn tất mới chuyển plan này vào `docs/finish/`
và sửa các liên kết.
