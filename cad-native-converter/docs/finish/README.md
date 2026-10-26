# Các mốc đã hoàn tất

Chỉ lưu đầu việc đã có kết quả/bằng chứng; các plan lớn còn dở ở docs và checklist [IMPLEMENTATION_STATUS](../IMPLEMENTATION_STATUS.md).

- F17–F18: [version, rebuild cùng key, export và kiểm thử corpus](2026-10-25-versions-exports.md).
  [Plan 23](../23-versions-exports-and-corpus-plan.md) còn mở cho 4 file và các codec/fidelity gate.

- 25/10/2026: [reader-0.1](10-reader.md) được chuyển vào đây như báo cáo mốc triển khai lịch sử; các giới hạn vẫn giữ nguyên.
- F12–F15: [account/thư viện file, MongoDB/MinIO, Docker, i18n và auth errors](2026-10-25-account-storage-docker.md), kèm [test audit mới](../validation/2026-10-25-plan-audit-checks.json).
- F16: [đợt sửa display ECS đã kiểm chứng](2026-10-25-ecs-display.md): hatch, linetype, font và ký hiệu; plan 22 vẫn còn gate mở.
- Việc ưu tiên chưa hoàn tất: [plan 22 — fidelity ECS theo ảnh](../22-ecs-layer-fidelity-repair-plan.md). [Audit toàn bộ docs](../validation/2026-10-25-plan-audit.md).

- Nghiên cứu corpus ban đầu 10 DWG: [kết quả](11-corpus-results.md), [evidence](../validation/2026-10-24-corpus.json).
- Nghiên cứu bộ mẫu bổ sung 27 DWG + 1 DWF: [đánh giá](15-expanded-corpus-assessment.md), [evidence](../validation/2026-10-24-expanded-corpus.json).
- Docs UI và API reader adapter: [23 tests + live docs evidence](../validation/2026-10-24-docs-ui.json). Chưa phải viewer fidelity pass.

- F03–F09: [reader fix, format-pair API, text metrics và viewport/DXF subset](2026-10-24-conversion-subset.md), kèm live browser/API/roundtrip evidence. Không phải full fidelity pass.

Việc đang làm và bước tiếp theo nằm trong checklist; các plan 14–19 chưa hoàn tất vẫn ở docs.

- F10 / U00: [thiết kế nguồn content/URL và API docs](2026-10-24-source-input-design.md). URL downloader chưa triển khai; plan 21 ở ngoài finish để làm tiếp U01–U06.

- F11: [khởi động trùng instance/data-dir lock](2026-10-24-startup-lock.md), thêm thông báo lỗi rõ và dừng phiên QA cũ đang rảnh.

- [Text/export/UI subset 25/10](2026-10-25-text-export-ui-subset.md) — có giới hạn, plan 24 vẫn mở.
- [Bản xem cho 31 file corpus](2026-10-25-corpus-display-readers.md) — DWF, ACIS edge display và DWG lớn; chưa full CAD fidelity.
