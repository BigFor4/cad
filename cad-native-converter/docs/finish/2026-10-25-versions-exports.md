# F17–F18 — versions, rebuild, export và kiểm thử corpus

Ngày 25/10/2026, Asia/Bangkok. Phạm vi: các chức năng file/version và subset export
đã kiểm chứng. [Plan 23](../23-versions-exports-and-corpus-plan.md) còn mở vì codec,
large-file và fidelity gates chưa hoàn tất.

## F17 — file/version/rebuild

- MongoDB giữ logical files, version metadata và object references. Nguồn/artifact/metadata lớn ở MinIO.
- File cũ thành V1, giữ URL, source hash và object keys. Upload version thêm một nguồn immutable;
  version active chỉ đổi khi người dùng chọn. Source format suy ra từ extension và được xác minh lại bằng bytes.
- Menu ba chấm có Open, quản lý version, Download, Rebuild và Delete. Version modal có uploader/time,
  Active/Open/Rebuild/Delete từng bản và Upload new version. Delete mở confirm modal.
- Rebuild file chỉ active, theo xác nhận của người dùng. Rebuild version chọn đúng ID.
  Giữ job ID, version number, conversion settings, artifact/metadata keys; cache tải dùng no-store.
  Các export settings khác nhau có key/cache riêng; cùng settings được deduplicate và rebuild tại key cũ.
- Link không query chọn active; `?version=<id>` hoặc số thứ tự chọn một version và giữ query sau reload.
- Xóa active chọn bản ready mới nhất còn lại, hoặc upload mới nhất nếu không còn ready. Xóa bản cuối xóa file.
- Tất cả thao tác kiểm owner. Mutation lock đồng bộ upload/activation/deletion; private verification datetimes
  không bị serialize vào response public gây HTTP 500.

## F18 — export và kiểm thử

- API writer: SVG vectors, ASCII AC1024 DXF, original vector PDF và CADVIEW diagnostic display 0.3.
  PDF nhúng TTF/Unicode mapping khi font cho phép embedding. SVG dùng cùng display list với viewer.
- Read subset: DWG, DXF, CADVIEW, static SVG và classic-xref PDF paths trang đầu. DWF/DWFx lưu/tải bản gốc;
  writer DWG/DWF/DWFx và W2D/XPS reader chưa triển khai. Không dùng CAD SDK/converter bên ngoài.
- CLI/API giữ exact `formatForm`/`formatTo`, một đích mỗi request. Account API có OpenAPI riêng ở
  `/openapi-account.json`. Account API console gửi session/CSRF headers.
- Zero-length bulge không còn làm E1 dừng cả job. Mẫu không có geometry được hỗ trợ trả
  `NO_RENDERABLE_GEOMETRY`; giới hạn lớn trả lỗi profile rõ. Source bytes không bị sửa.

## Bằng chứng

- Python **56 tests pass** khi bật MongoDB/MinIO/Mailpit thật trong database/bucket QA riêng.
- Frontend build/lint pass; **13 unit/i18n tests pass**; Playwright version lifecycle pass.
  Các ảnh UI ở `cad-native-view/test-results/versions-*.png` (ignored).
- Tài khoản/file thực người dùng: b38c2a3bd99845948015a6f7ea83b6dd; rebuild xong với
  `cad-native-display-0.3`, job vẫn `9bffbdb40e78449fbe354a9e3b752dd5`, 3 artifact key giữ nguyên,
  source SHA giữ nguyên, versionCount=1; Open version nạp được đúng query.
  [Evidence](../validation/2026-10-25-live-version-rebuild.json).
- **31 drawing files + 3 auxiliary files** được inventory qua API: **26 succeeded-partial, 5 chưa convert**.
  Corpus chạy ở các build của lượt triển khai; retest delta cập nhật DWF/SVG/DXF, PDF lớn cũng được kiểm
  thêm bằng reader mới và vẫn vượt budget. [Từng file](../validation/2026-10-25-version-corpus-api.json).
- 9 export jobs SVG/PDF/DXF từ ECS DWG, sample SVG, sample DXF thành công;
  SVG parse XML hợp lệ. PDF được mở bằng pypdf 6.21.2, render bằng PyMuPDF 2.0 ngoài production;
  các dòng SMALL REV / TRIANGLE FOR / PAPERSPACE đọc được.
  [Evidence](../validation/2026-10-25-export-api.json). PDF ECS còn cảnh báo missing glyph;
  font SHX/custom glyph/plot layout vẫn chưa được chứng nhận đầy đủ.
- `tools/qa-requirements.txt` chỉ phục vụ QA, không được cài trong image converter.

Không đánh dấu full CAD fidelity, 42 hướng hay toàn bộ plan hoàn tất. Các cảnh báo
trong fidelity report và 4 file còn lại vẫn là đầu việc mở.
