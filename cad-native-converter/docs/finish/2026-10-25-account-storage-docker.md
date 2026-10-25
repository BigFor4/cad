# F12–F15 — account, thư viện file, MinIO và Docker

Ngày 25/10/2026, Asia/Bangkok. Hoàn tất các hạng mục dưới đây trong phạm vi
`dwg-react` hiện tại; không phải chứng nhận đầy đủ CAD fidelity hay migration
mọi hệ thống được nhắc trong kế hoạch cũ.

## Đã triển khai

- **F12 — backend account/storage:** dùng trực tiếp converter Python, không
  service Node riêng. MongoDB giữ users, hash sessions/tokens và metadata quản lý
  nhỏ; MinIO giữ file gốc, request, metadata CAD, reports và artifacts cùng prefix.
  Signed staging upload được kiểm size/format/hash, cố định nguồn immutable;
  tải qua presigned GET sau kiểm owner. Worker dùng MongoDB claims/leases,
  attempt fencing, reconcile và thư mục tạm; xóa file có tombstone/cleanup.
- **F13 — FE:** login/register/logout, verification/reset/change password,
  thư viện file có search/filter/paging/download/retry/delete; modal chọn file
  đã convert và nút upload; route viewer mở lại sau refresh; tải CADVIEW và
  report qua signed URL; export snapshot đi qua cùng storage backend.
- **F14 — Docker:** Dockerfile build converter có API và worker/subprocess
  convert; Compose chạy MongoDB/MinIO/Mailpit với healthchecks và internal DNS;
  public MinIO endpoint dành cho browser. Thêm font Liberation cho Linux.
- **F15 — UX và lỗi:** nội dung account/library và chọn ngôn ngữ cho 9 locale,
  eye toggle độc lập trên các ô password. ApiError đặt trong module dùng chung,
  sửa lỗi chạy `python -m cad_native.server` trả 500 thay cho lỗi 4xx dự kiến.

Dependency storage mới được ghi trong `requirements.txt` và
[runbook](../cloud-storage.md). Các dependency này không phải CAD engine.

## Bằng chứng

- [Kết quả audit/test và source hashes](../validation/2026-10-25-plan-audit-checks.json).
- Backend suite chạy lại ngày 25/10: **38 tests, 0 failures/errors/skips** trên
  Python Windows, gồm integration với MongoDB/MinIO thật và SMTP test, tài nguyên
  test riêng. Kiểm tra owner isolation, immutable source, convert/download,
  lease recovery/export, delete, đổi mật khẩu và single-use email tokens.
- FE lint/build và **12 unit/i18n tests** pass. Browser checks xác nhận account
  flows, 9 locale, upload/mở lại, lỗi đăng nhập và export geometry subset.
  Chi tiết hostname của lượt audit nằm trong JSON và [audit](../validation/2026-10-25-plan-audit.md).
- Lượt trước đã build/chạy image Linux với healthchecks và chạy **38 container
  tests (6 skipped theo điều kiện platform/integration/corpus)**; không đánh đồng
  với 38 tests đầy đủ trên host Windows. Arial-native fixture cần font Arial thật.
- Tool `cad_native.import_local` đã được smoke-test trong lượt triển khai:
  chạy lại không trùng source/job, nguồn và checksum được giữ nguyên. Đây là
  bằng chứng smoke của tool, không phải migration dữ liệu thật của người dùng.

## Giới hạn còn mở

- Chưa có arbitrary HTTPS URL source importer/SSRF gates của plan 21. Signed
  download của artifact MinIO không đồng nghĩa hỗ trợ import URL tùy ý.
- Dữ liệu `data/` cũ của người dùng chưa được migration/gán owner; không xóa nguồn.
- Chưa có full native version history, DWG writer, PDF/DWF codecs, InstancedMesh/
  material-group recovery hoặc oracle CAD theo các plan lớn.
- Sai font/linetype/hatch/leader/dimension trong ảnh vẫn là backlog
  [plan 22](../22-ecs-layer-fidelity-repair-plan.md). Không chuyển plan đó vào finish.
- SMTP/Docker local đã kiểm; không chứng nhận production deployment/quota/load,
  mọi vendor corpus hoặc pixel-perfect AutoCAD match.

[Cách chạy và API hiện tại](../cloud-storage.md) được giữ ngoài finish để sử dụng.
