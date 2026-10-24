# Kế hoạch chuyển tích hợp CAD sang converter tự viết

Ngày khảo sát: 24/10/2026. Tài liệu mô tả công việc dự kiến; chưa thay đổi frontend, backend hoặc môi trường đang chạy.
Mã hiện tại được đọc để xác định hợp đồng tích hợp và hành vi cần giữ, không được sao chép vào repo mới.
Trong tài liệu, `BE` là `../p0323-esti-mate-maintenance-backend`, `FE` là `../p0323-esti-mate-maintenance-frontend`, tính từ gốc repo này.
Các số dòng là tại thời điểm khảo sát và cần đối chiếu lại trước khi triển khai migration.

## 1. Phạm vi và ràng buộc

- Converter mới được tự triển khai bằng Python/C++ với thư viện chuẩn, không dùng CAD SDK, CAD library, mã nguồn chuyển đổi có sẵn hoặc cloud runtime.
- Parser, writer DWG, mô hình dữ liệu, SVG reader/writer, phép đo, hàng đợi và adapter đều phải là mã mới của dự án.
- Chỉ cam kết phiên bản DWG và loại object đã có implementation cùng bộ kiểm chứng; không dùng nhãn “hỗ trợ DWG” chung cho mọi phiên bản.
- Giữ API quản lý bản vẽ hiện có trong giai đoạn tích hợp để bảo toàn session, ownership, đường dẫn và lịch sử version.
- Chưa bật converter mới làm mặc định trước khi đạt các cổng nghiệm thu ở mục 10.

## 2. Hiện trạng đã xác minh

| Khu vực | Tham chiếu | Hành vi hiện tại và hệ quả |
| --- | --- | --- |
| Prefix route | `BE/src/app.ts:134`; `BE/src/routes/_index.ts:56` | Route thực tế là `/api/cad-drawings`. |
| Auth/owner | `BE/src/routes/cadDrawings.routes.ts:21`, `:35` | Session được xác minh tại router; truy vấn bản vẽ gắn owner và trạng thái xóa. |
| Upload | `BE/src/routes/cadDrawings.routes.ts:49`, `:70` | Chỉ nhận DWG, kiểm tra extension và header; lưu bản gốc lên DigitalOcean Spaces. |
| Artifact | `BE/src/routes/cadDrawings.routes.ts:95` | Trả URL DWG và `preparedDrawing`; thiếu artifact sẽ enqueue chuyển đổi. |
| Version | `BE/src/routes/cadDrawings.routes.ts:117`, `:122`, `:146`, `:158` | Có list/upload/set active/delete version; upload xử lý cạnh tranh số version. |
| Worker | `BE/src/service/cadDrawingArtifactService.ts:20`, `:60`, `:156` | Job gắn drawing/version/format; claim bằng lease, chạy lần lượt trong tiến trình. |
| Browser conversion | `BE/src/service/cadDrawingArtifactService.ts:100`, `:121` | Puppeteer mở frontend `/oda-preconvert` để tạo scene. |
| Recovery | `BE/src/service/cadDrawingArtifactService.ts:163`, `:179` | Failed có khoảng chờ 30 giây; resume lấy queued/failed/processing hết lease theo lô tối đa 50. |
| Cloud proxy | `BE/src/app.ts:122`; `BE/src/middleware/drawingweb.middleware.ts:5`, `:41` | `/api/drawingweb` gọi `cloud.opendesign.com/examples/fps`; đổi prefix không làm luồng offline. |
| Runtime frontend | `FE/utils/odaDwgDatabaseBridge.js:17`, `:134` | Browser tải `DrawingWeb.js`, mở DWG bằng runtime ODA. |
| Cloud client cũ | `FE/utils/odaOpenCloudClient.js:1`, `:8`, `:43`, `:69`, `:209` | Còn `@inweb/client`, cấu hình ODA, listing legacy và GLTF/properties từ cloud. |
| Client backend | `FE/utils/cadDrawingClient.js:4`, `:78`, `:154` | Dùng API riêng nhưng `getFile` vẫn có nhánh fallback legacy. |
| Nạp scene | `FE/utils/odaOpenCloudClient.js:181`; `FE/components/OdaEditor.vue:1027` | Ưu tiên artifact; thiếu artifact tải DWG và chuyển đổi trong browser. |
| Export/save | `FE/components/OdaOpenCloudWorkspace.vue:566`, `:594` | Tải DWG gốc, gọi writer runtime trong browser, rồi download hoặc upload version mới. |
| Writer | `FE/utils/odaDwgDatabaseBridge.js:2071` | `createSyncedDwg` cần source DWG và scene, mở lại runtime để rebuild Model Space. |
| Properties | `FE/components/OdaEditor.vue:2042`, `:2086`, `:2101` | Có mở lại DWG cho text và nhánh lấy properties qua cloud client. |
| Layers | `FE/components/OdaEditor.vue:2201` | Panel dựng từ scene/CDA; không có hợp đồng API đầy đủ cho native layer/group. |
| Length | `FE/components/OdaEditor.vue:2947` | Tổng độ dài tính từ các đoạn hiển thị, có thể sai khác native curve. |
| SVG | `FE/static/Three/js/DrawingLocalDwg.mjs:269`, `:335` | SVG phục vụ vector hóa nội bộ; chưa có luồng API export/import SVG độc lập trong các entrypoint được khảo sát. |

## 3. Chênh lệch giữa hiện trạng và yêu cầu

- Reader metadata hiện tại bắt đầu từ Model Space rồi lần theo block definitions: `FE/utils/odaDwgDatabaseBridge.js:250`.
- Layer được phát hiện qua entity sử dụng layer tại dòng 303–314; cách này không chứng minh đã đọc đủ layer trống hoặc không được tham chiếu.
- Kết quả tại dòng 574 gồm entries, layers, lineweight display và background; chưa có native GROUP dictionary hoặc layer filter/group model.
- `FE/static/Three/js/DrawingEntityDescriptor.mjs:10` chỉ dựng geometry chính xác cho top-level line, circle, arc, polyline; block instance bị loại tại dòng 11.
- Descriptor hiện có `instancePath` rỗng tại dòng 31; cần ID của definition/member/occurrence riêng cho nested INSERT.
- `FE/static/Three/js/DrawingLocalDwg.mjs:95` chuyển text sang outline; dòng 154 lấy mẫu curve; geometry hiển thị không giữ đủ ý nghĩa CAD.
- Dòng 120 từ chối raster resource; cần chính sách resource rõ ràng thay vì giả định mọi bản vẽ chỉ có vector.
- Yêu cầu mới cần canonical model có layer đầy đủ, GROUP, block, layout, đơn vị, WCS/OCS, geometry chính xác, properties và báo cáo coverage.
- “Group layer” phải được biểu diễn thành các khái niệm riêng: native entity GROUP, block instance, layer filter/group và nhóm ứng dụng; không tự suy ra chúng từ tên layer.

## 4. Ranh giới canonical model và scene cache

- Canonical model là nguồn dữ liệu CAD chính; tọa độ dùng double precision, handle/ID dùng chuỗi, không ép sang số JavaScript.
- Giữ geometry native, quan hệ owner/reference và thứ tự vẽ độc lập với buffer hiển thị.
- `FE/static/Three/js/DrawingPreparedScene.mjs:3` định danh cache hiện tại là `native-scene-v3`.
- Encoder tại dòng 35–50 chỉ nhận Mesh/LineSegments phẳng và lưu geometry buffers, matrix, userData; đây là hợp đồng render, không phải DWG interchange.
- Viết adapter tương thích bằng mã mới dựa trên hợp đồng dữ liệu đã ghi nhận; không copy encoder/decoder hoặc thuật toán cũ vào converter mới.
- Nếu cần hỗ trợ đọc cache cũ, frontend hiện hữu có thể giữ decoder trong giai đoạn chuyển tiếp; việc này không biến decoder thành dependency của converter.
- Artifact mới phải có schema version, converter version, source checksum, transform/unit contract và reference tới canonical revision.
- Khi adapter không biểu diễn được một object, ghi coverage/warning; không xóa object khỏi canonical model.
- Không xuất ngược DWG từ Float32 render buffers; mọi edit phải được chuyển thành operation trên geometry và entity ID của canonical model.

## 5. Đơn vị, tọa độ và phép đo

- Ghi riêng drawing units, đơn vị đầu ra, độ chính xác và trạng thái unitless; không tự coi unitless là millimetre.
- Định nghĩa phép biến đổi CAD sang viewport tại một boundary duy nhất; frontend hiện dùng quy ước `(-x, z, y)` và có top projection.
- API trả tọa độ WCS/OCS, elevation/normal và transform của từng occurrence; top view chỉ là một phép chiếu hiển thị.
- Length/perimeter/area phải lấy từ tham số native, bao gồm bulge, arc sweep, spline tolerance và transform của INSERT.
- Với block lồng nhau, phân biệt phép đo definition và occurrence; thống kê layer/group phải tránh đếm lặp entity cùng occurrence.
- Với nonuniform scale, phép đo cần tính trên geometry đã biến đổi; không nhân mọi độ dài bằng một scale trung bình.
- Kết quả dùng status `exact`, `numerical`, `unsupported` hoặc `undefined`, kèm phương pháp và tolerance; entity không hỗ trợ trả lý do thay vì số 0.
- Thay `measureSelectedLength` hiện tại bằng metrics canonical khi tích hợp; các thao tác preview vẫn được phép dùng render geometry.

## 6. Worker và lưu trữ của service mới

- Service mới xử lý hoàn toàn trên local filesystem; thư mục nguồn, tạm, kết quả và job state nằm dưới data root cấu hình.
- Mỗi job gắn source checksum, tenant/drawing/version, tùy chọn, converter version và schema version để deduplicate đúng revision.
- Tách tiến trình parse/write khỏi HTTP handler; áp hạn mức kích thước, CPU, bộ nhớ, timeout và số job đồng thời.
- Claim bằng lease có heartbeat và job generation; worker cũ hết lease không được ghi đè kết quả của worker mới.
- Chỉ retry lỗi tạm thời với số lần hữu hạn, exponential backoff và jitter; format không hỗ trợ hoặc file hỏng là lỗi kết thúc.
- Sau crash, khôi phục queued/lease hết hạn từ journal bền vững; không dựa vào Promise queue trong bộ nhớ.
- Ghi artifact vào file tạm, flush và atomic rename; chỉ công bố `ready` sau khi verify checksum và manifest.
- Giữ trạng thái tương thích qua facade: queued, processing, ready, failed; bổ sung code/retryable/coverage mà không làm UI cũ hiểu sai.
- Frontend đang nghe socket tại `FE/utils/cadDrawingClient.js:24`; cần adapter event hoặc API polling mới khi thay worker.
- DigitalOcean Spaces là storage của ứng dụng hiện tại, khác với cloud conversion runtime.
- Bỏ cloud conversion không tự di chuyển DWG/version đang lưu trên Spaces; facade có thể tải về local worker trong giai đoạn tích hợp.
- Nếu yêu cầu toàn bộ hệ thống offline, tạo migration storage riêng: inventory, checksum, quyền truy cập, tải lịch sử version, đổi resolver và đối soát.
- Repo converter không tự nhận credentials Spaces hoặc mở kết nối cloud; app chịu trách nhiệm chuyển bytes qua boundary nội bộ.

## 7. Trình tự migration dự kiến

1. Chốt inventory DWG version/entity/resource của corpus và bảng supported/unsupported trước khi thay bất kỳ luồng production nào.
2. Chốt canonical schema, API contract, status/error codes và tiêu chuẩn preservation để frontend/backend review độc lập.
3. Hoàn thiện parser/writer tự viết cho scope DWG đã chọn và kiểm chứng độc lập; phiên bản ngoài scope phải báo unsupported.
4. Xây API phân tích/layer/group/entity/metrics và export SVG từ canonical model; thêm coverage manifest cho từng job.
5. Xây enriched SVG/bundle và SVG import với quy tắc giữ ID, metadata, units, transform, resources và operation mapping.
6. Chạy converter mới trên bản sao corpus, so sánh với golden files và kết quả đo đã xác nhận; không thay active version.
7. Viết facade tích hợp dự kiến tại backend: gọi service nội bộ, map job/artifact và giữ query owner/version hiện có.
8. Viết adapter scene mới, thay nguồn nạp trong frontend và thêm màn hình coverage; chưa bật mặc định trước nghiệm thu.
9. Chuyển properties, exact metrics, export DWG và save version sang server; dùng sourceVersion/revision để kiểm tra cạnh tranh.
10. Bật thử có giới hạn bằng cấu hình, lưu kết quả đối soát và giữ đường rollback; không âm thầm fallback sang cloud trong chế độ offline.
11. Backfill artifact theo từng source version, có checkpoint và kiểm tra source checksum trước khi gắn artifact vào version.
12. Sau nghiệm thu mới xóa dependencies/route cloud, browser runtime, Puppeteer preconvert và legacy fallback ở tất cả nhánh.

## 8. Bảo toàn auth và lịch sử version

- Session và authorization thuộc backend hiện có; converter nội bộ không trở thành API download công khai bằng path tùy ý.
- Giữ owner scope của `cadDrawings.routes.ts:21`, lọc soft delete và kiểm tra version tại dòng 166.
- Artifact phải gắn chính xác source storage key/checksum và source version; job cũ không được gắn vào bản upload mới.
- Không ghi đè DWG gốc; export có edit tạo kết quả mới, save tạo version mới, active version chỉ đổi sau khi lưu thành công.
- Giữ kiểm tra cạnh tranh số version tại dòng 129–139; nếu dùng canonical revision, thêm precondition tương ứng.
- Giữ URL cũ và mapping `legacyFileId` trong giai đoạn migration; import legacy phải được thực hiện bằng quy trình được phép truy cập nguồn.
- Invalidate cache theo owner/drawing/version/checksum/format; không dùng tên file hoặc URL ký tạm thời làm căn cước duy nhất.
- Có thể rollback binding artifact/UI về phiên bản trước mà không xóa source, canonical model hoặc kết quả đối soát.

## 9. Giới hạn preservation của writer và SVG round-trip

- SVG thông thường thiếu native dimensions, constraints, block semantics, XData, proxy payload và nhiều dictionary; không hứa khôi phục toàn bộ DWG từ ảnh vector đó.
- Enriched SVG/bundle cần source provenance, ID ổn định, CAD metadata và canonical/source archive để khôi phục entity chưa bị sửa trong phạm vi writer hỗ trợ.
- Lưu raw bytes của unknown object chỉ là dữ liệu lưu trữ; điều đó chưa chứng minh writer có thể đặt object vào DWG đã sửa.
- Khi handle, owner, pointer, object size, offset, section/page hoặc checksum thay đổi, raw payload có thể chứa reference cần cập nhật mà parser chưa hiểu.
- Không ghép lại unknown object bằng cách copy bytes rồi tuyên bố bảo toàn; phải có cơ chế relocation/reference được chứng minh cho đúng object/version.
- Chế độ strict phải từ chối ghi khi dependency closure của edit chạm cấu trúc chưa hiểu hoặc không thể chứng minh an toàn.
- Nếu có chế độ xuất giới hạn, người gọi phải chọn rõ và nhận loss manifest; không trả trạng thái “đầy đủ” cho file bị thiếu semantic data.
- Byte-for-byte pass-through chỉ áp dụng khi không sửa file và trả lại source đã kiểm checksum; không chứng minh round-trip chỉnh sửa.

## 10. Điều kiện nghiệm thu trước chuyển mặc định

- Không có request cloud/ODA từ upload, mở artifact thiếu/lỗi, properties, import SVG, export DWG, save version hoặc job recovery.
- Converter chạy với Python/C++ standard library đã khai báo, không yêu cầu browser, CAD binary, SDK hoặc gói CAD ẩn.
- Layer trống, native groups, nested blocks, units, transforms, exact metrics và báo cáo unsupported có fixture/expected result cụ thể.
- Dữ liệu unsupported không bị loại âm thầm; strict writer chặn trường hợp không thể bảo toàn và nêu object/reference gây chặn.
- Bộ test bao phủ source/version cạnh tranh, cross-owner access, retry hữu hạn, worker chết, lease hết hạn, artifact cũ và cache invalidation.
- Với tập DWG hỗ trợ, output được reopen bằng parser độc lập hoặc ứng dụng kiểm chứng được phép; kiểm counts, geometry, metadata và references.
- Với enriched SVG, thử vòng DWG → SVG/bundle → DWG cả không sửa và sửa; kiểm riêng semantic fidelity, hình ảnh và số đo.
- Với SVG thường, nghiệm thu theo phạm vi import công bố; không gộp kết quả đó với cam kết preservation của enriched bundle.
- Loại bỏ production cloud dependency và chuyển storage toàn hệ thống là các hạng mục còn chờ triển khai; tài liệu này chưa thực hiện chúng.
