# Rà soát docs và implementation — 25/10/2026

Phạm vi: các Markdown ở gốc `docs`, mục lục `finish`, code converter/FE liên quan,
Docker và các bộ kiểm thử ứng dụng. Đây là audit hiện trạng, không triển khai
rendering hay downloader mới. Nội dung thiết kế trong tài liệu được đọc như
tài liệu tham chiếu, không thay thế yêu cầu mới của người dùng.

## Kết quả phân loại

| Tài liệu | Kết luận | Căn cứ / việc còn lại |
|---|---|---|
| 01-plan | Một phần, giữ ngoài finish | Còn DWG writer, canonical/preservation, version và oracle gates |
| 02-architecture | Thiết kế tham chiếu, giữ ngoài finish | C++/SQLite/facade là thiết kế cũ; runtime mới là Python + MongoDB/MinIO được người dùng chấp thuận |
| 03-dwg-engine | Một phần | Reader có subset; writer và nhiều format/version/entity chưa có |
| 04-data-model | Một phần | Shared scene/identity/metrics có subset, chưa đầy đủ model/coverage |
| 05-svg-roundtrip | Chưa hoàn tất | SVG writer subset có; chưa SVG reader và SVG → DWG semantic/native round trip |
| 06-api | Chưa hoàn tất | API dự thảo rộng hơn runtime; chưa đủ query/edit/version/cancel/strict export theo contract gốc |
| 07-migration | Một phần | App `dwg-react` mới đã tích hợp converter; không chứng minh migration mọi repo/legacy flow được nhắc trong plan gốc |
| 08-validation | Chưa hoàn tất | Có unit/integration/browser tests; chưa full corpus release, oracle và layer registration |
| 09-sources-decisions | Tài liệu tham chiếu | Decision log và câu hỏi discovery, không phải một implementation plan có thể đóng bằng số tests |
| 10-reader | Mốc reader-0.1 đã thực hiện trong scope | Chuyển báo cáo lịch sử vào `finish/10-reader.md`; giữ nguyên ngày và giới hạn cũ |
| 12-version-roadmap | Một phần | Mới reader subset AC1021/AC1024/AC1032; không đủ 13 mã header |
| 13-running-service | Usage offline, giữ ngoài finish | Thêm chỉ dẫn `--local-storage`; không coi là account-mode runbook |
| 14-multiformat | Một phần | Chưa DWG/DWF/DWFx writers/readers đầy đủ và interop gates |
| 16-vector-pdf | Chưa hoàn tất | Không có PDF conversion runtime/codec |
| 17-fidelity-threejsview-api | Một phần | Format-pair/packet/text subset có; font/linetype/hatch/dynamic snap và fidelity chưa đạt |
| 18-live-fidelity-snap | Một phần | App flow tests và QA cũ có; ảnh mới vẫn sai và chưa đăng ký reference cùng ROI/source |
| 19-viewport-format-pair | Một phần | Diagnostic snapshot/exports có; material groups/InstancedMesh bị reject, chưa đủ encoders/replay/oracle |
| 20-conversion-runtime | Usage, giữ ngoài finish | Ghi rõ cách tải artifact khác nhau giữa account và offline mode |
| 21-content-url | U00 hoàn tất, U01–U06 chưa đủ | Signed GET từ MinIO không phải endpoint import URL tùy ý; chưa có HTTPS downloader/SSRF gates |
| cloud-storage | Runbook đang dùng | Auth/storage/library/Docker có implementation và kiểm thử; ghi mốc hoàn tất riêng, không archive hướng dẫn vận hành |
| 22-ecs-layer-fidelity | Mới lập, chưa triển khai | L00–L05 còn mở; font → linetype → hatch → leader/dimension → QA |

Các báo cáo corpus 11/15 và các mốc F03–F11 đã ở `finish` từ trước; không di chuyển
lần nữa và không đổi hồi tố kết quả audit lịch sử.

## Bằng chứng implementation

- `cad_native/cloud.py`, `api_errors.py`, `server.py`: account, session/token,
  ownership, MinIO keys/URLs, job claim/lease/reconcile và worker subprocess.
- `Dockerfile`, `compose.yaml`: build/chạy converter gồm worker, storage và email.
- `../cad-native-view/src/AccountApp.tsx`, `components/FileLibrary.tsx`,
  `components/PasswordField.tsx`, `lib/accountClient.ts`, `lib/cadNativeClient.ts`:
  account/library/eye toggle/i18n và tải CADVIEW qua signed URL.
- `cad_native/scene.py:primitive`: chưa dựng HATCH/LEADER/DIMENSION trong CADVIEW.
- `../cad-native-view/public/cad-native/threejsview.mjs:createView`: đường cơ bản
  dùng LineBasicMaterial; text canvas dùng family từ layout, cần kiểm chuỗi font loader.
- `captureSnapshot`: material groups/InstancedMesh chưa được decomposition.
- `conversion.py`: codec subset DWG/DXF/THREEJSVIEW → SVG/DXF/THREEJSVIEW;
  không tự coi enum PDF/DWF/DWFx/DWG output là codec đã triển khai.

Kết quả chạy lại nằm trong [evidence JSON](2026-10-25-plan-audit-checks.json).
Backend chạy với MongoDB/MinIO thật và SMTP test, dùng DB/bucket riêng;
không đổi mật khẩu, import hay xóa dữ liệu thật của người dùng. Browser tests
dùng phiên kiểm thử riêng; không dùng tài khoản/profile Chrome cá nhân.

### Lượt chạy và giới hạn hostname

- Backend: **38 tests pass, 0 skip**, gồm integration storage/email thật trên
  Python Windows. Kết quả Linux được ghi riêng trong báo cáo mốc, không gộp số.
- FE lint/build pass; **12 unit/i18n tests pass**.
- Browser suite trên `localhost:5173`: **4 pass, 1 fail** ở assertion cuối của
  migration smoke. Test chỉ whitelist hostname `127.0.0.1` nên coi request của
  chính frontend localhost là external; các assertion upload/render/export đã
  chạy thành công trước kiểm tra này. Đây là hạn chế harness, không phải bằng
  chứng rằng fidelity ảnh mới đã được sửa.
- Đã chạy lại riêng migration smoke ở `127.0.0.1:5173`: pass; sau đó full suite
  cấu hình mặc định **5/5 pass** (gồm regression đăng nhập localhost tường minh).
  JSON giữ cả lượt fail do harness và các lượt rerun, không xóa kết quả ban đầu.
- Audit không thay code production hoặc sửa test ở repo FE; lỗi whitelist host
  còn được ghi nhận để sửa ở lượt làm test phù hợp.

## Quyết định đóng/mở

- Archive báo cáo reader-0.1 và thêm mốc [account/storage/Docker](../finish/2026-10-25-account-storage-docker.md).
- Các plan lớn còn gate mở giữ nguyên ở gốc docs; không có plan lớn 14–21 nào
  đủ điều kiện chuyển toàn bộ vào finish sau audit này.
- Dữ liệu local cũ: công cụ import đã smoke-test trước đó; dữ liệu người dùng
  chưa được migration vì chưa gán owner cụ thể. Không đánh dấu việc đó đã xong.
- PDF/AutoCAD pixel match, unsupported CAD families và URL downloader vẫn là backlog.
