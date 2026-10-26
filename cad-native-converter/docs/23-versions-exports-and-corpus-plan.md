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

## Trạng thái cập nhật sau F20 và bàn giao ngày 27/10

Theo dõi hiện hành tại [backlog 2026-10-27](2026-10-27/README.md). Các mốc lifecycle ở trên đã có bằng chứng; không suy ra full native fidelity từ chúng.

- [x] DWF6/W2D reader **2D display subset** cho `blocks_and_tables.dwf`; full plot semantics/writer còn B07.
- [x] PDF mẫu lớn convert được sau sửa fill winding + indexed mesh (vẫn subset, không native semantics).
- [x] Large-file **read-only display** cho Vinmec: F20 có overview + 150 tile, vượt giới hạn profile 200000 trước đây; native fidelity/edit/export lớn còn B09.
- [ ] Full native 3DSOLID/PLANESURFACE: hai mẫu aerial và sun/sky đã có ACIS edge wireframe ở F20, chưa đủ BRep/surface/editing; theo B09.
- [ ] DWG/DWF/DWFx writers và independent CAD interoperability gates của plan 14/16/17/19.
- [ ] Full layer/font/plot/SHX/selection/snap fidelity của plan 22 và checklist N01–N10.
- [ ] URL ingestion U01–U06 của plan 21.

Lượt lịch sử của plan này: **27/31 job thành công trong subset**, có bốn lỗi trong [evidence API cũ](validation/2026-10-25-version-corpus-api.json).
Mốc F20 sau đó: **[31/31 file có bản xem subset](finish/2026-10-25-corpus-display-readers.md)**, nguồn không đổi SHA; DWF đã có geometry 2D subset. Không chứng nhận đầy đủ layer/hình học; ảnh mới PDF/ECS cần sửa theo D02/D06 và các gate fidelity còn mở.

Plan này và các plan lớn chưa đủ gate giữ ở docs. Chỉ các mốc đã có code + test +
evidence được đưa vào finish; không đổi lỗi unsupported/resource limit thành thành công giả.
