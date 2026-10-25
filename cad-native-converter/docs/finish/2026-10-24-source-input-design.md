# F10 / U00 — thiết kế nguồn vào bằng content và URL

Ngày 24/10/2026. Đã hoàn tất **phần kế hoạch và API docs** theo yêu cầu bổ sung. Chưa triển khai URL downloader; không đánh dấu U01–U06 đã làm.

- [Plan 21](../21-content-and-url-source-plan.md): raw bytes đang chạy và async URL import dự kiến; hội tụ sourceVersionId, giữ formatForm/formatTo/một đích; staging/hash/format validation, quota/timeout, URL/DNS/peer/redirect checks, jobs/errors và test gates.
- [Runtime OpenAPI](../../contracts/runtime.openapi.json): vẫn 10 operations, mô tả rõ content upload; không khai URL import đã có runtime.
- [Proposal OpenAPI](../../contracts/conversion.proposal.openapi.json): 3 operations, thêm POST /v1/documents/from-url, typed request/job/error, response 202 và poll examples thành công/thất bại. Full-fidelity proposal được phân biệt với conversion subset đang chạy.
- Docs UI `/docs`: hai cách nhận nguồn, request/response/status/error examples; URL nhãn PLANNING, không có Execute/network download. Buffer/known-length stream dùng raw upload hiện tại.
- [Checklist tổng](../IMPLEMENTATION_STATUS.md): U00 đã xong; tiếp theo U01 shared source staging rồi U02–U06. Các mốc N01–N10 giữ nguyên và chưa coi hoàn tất.

Validation: sinh lại OpenAPI, kiểm JSON/$refs/Markdown links, giữ 35 tests runtime và smoke docs desktop/mobile (gồm flow content upload → conversion). Kiểm này xác nhận docs hiện tại, **không chứng minh URL import chạy được**. [Evidence](../validation/2026-10-24-source-input-design.json).

Ảnh local: [hai luồng trong docs](../../out/docs-source-input-source-input.png), [desktop](../../out/docs-source-input-desktop.png), [mobile](../../out/docs-source-input-mobile.png). Trang docs không phát request tới host URL mẫu.
