# Plan 23 — version, rebuild tại cùng key, export và corpus

Ngày 25/10/2026, Asia/Bangkok. Yêu cầu đã chốt: **Rebuild file chỉ version active**;
Rebuild version chọn đúng bản trong modal. [Phần đã hoàn thành](finish/2026-10-25-versions-exports.md).

## Đã kiểm chứng

- [x] Logical file + immutable upload versions, migration V1 giữ URL/key hiện có.
- [x] Danh sách có version button, modal quản lý, menu ba chấm với Open/Download/Delete/Rebuild.
- [x] Upload mới và upload version nhận diện extension, xác minh content, giữ active cũ khi thêm version.
- [x] Set active; link không query mở active; `?version=<ID hoặc số>` và Open version giữ đúng bản sau reload.
- [x] Rebuild giữ job, version, request settings và key artifact; native source hash không đổi.
- [x] Modal download chọn định dạng; modal confirm xóa file/version; ownership và đồng bộ mutation.
- [x] API xuất SVG, ASCII DXF, PDF vector và CADVIEW trong profile subset; file gốc tải nguyên bytes.
- [x] Dictionary cho 9 locale; frontend build/lint, unit và browser lifecycle tests.
- [x] Chạy API trên 31 drawing files và ghi rõ 3 auxiliary files được loại khỏi conversion.
- [x] Sửa lỗi zero-length bulge của E1; kết quả không có geometry hiển thị trả lỗi có mã thay vì empty success.

## Chưa hoàn thành

- [ ] DWF/W2D reader cho `blocks_and_tables.dwf`.
- [x] PDF mẫu lớn convert được sau sửa fill winding + indexed mesh (vẫn subset, không native semantics).
- [ ] Large-file profile cho Vinmec: 877536 occurrence trong audit, vượt profile 200000 entity.
- [ ] Native 3DSOLID/PLANESURFACE cho `visualization_-_aerial.dwg` và `visualization_-_sun_and_sky_demo.dwg`.
- [ ] DWG/DWF/DWFx writers và independent CAD interoperability gates của plan 14/16/17/19.
- [ ] Full layer/font/plot/SHX/selection/snap fidelity của plan 22 và checklist N01–N10.
- [ ] URL ingestion U01–U06 của plan 21.

Kết quả: **27/31 job thành công trong subset**, không chứng nhận đầy đủ hình học.
4 file còn lại có nguyên nhân rõ trong [evidence API](validation/2026-10-25-version-corpus-api.json).
Nguồn gốc không bị sửa. DWF lưu/tải nguyên bản được nhưng chưa convert sang geometry.

Plan này và các plan lớn chưa đủ gate giữ ở docs. Chỉ các mốc đã có code + test +
evidence được đưa vào finish; không đổi lỗi unsupported/resource limit thành thành công giả.
