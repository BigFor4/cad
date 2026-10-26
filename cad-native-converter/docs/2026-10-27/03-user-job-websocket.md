# D01 — WebSocket job events theo user

Trạng thái: **thiết kế, chưa triển khai**. Mục tiêu thay vòng GET job 500 ms ở FE bằng sự kiện từ BE; HTTP vẫn dùng cho snapshot, mutation và presigned download. Không tạo BE Node riêng, không mặc định dùng Socket.IO protocol trên endpoint WebSocket thuần.

## Kiến trúc và nơi thay đổi

| Thành phần | Dự kiến |
|---|---|
| `cad_native/server.py` hoặc module `job_events.py` mới | Upgrade `/v1/events`, xác thực session, quản lý kết nối, subscribe/resync và đóng kết nối |
| `cad_native/cloud.py` | Phát sự kiện sau cập nhật DB thành công tại enqueue/rebuild/start/finish/fail/delete; completion chỉ sau khi artifacts đã publish xong |
| `contracts/*` và `cad_native/web/*` | Contract event riêng có version, capability realtime và hướng dẫn docs 9 locale sau khi chạy được |
| FE `jobEvents.ts`/provider mới | Một WebSocket cho phiên đăng nhập, routing job subscriptions, reconnect và invalidate store |
| `cadNativeClient.ts`, library/version/viewer flows | Bỏ polling dày, subscribe rồi đọc snapshot; giữ cancellation/timeout và error UI rõ ràng |
| `vite.config.ts`, cấu hình deploy proxy | Bật WS upgrade cho `/cad-api` cùng rewrite; production WSS cùng origin, không hardcode localhost |

BE hiện là Python HTTP server và worker subprocess. Ưu tiên triển khai transport tương thích stack hiện có; nếu chọn stdlib phải thực hiện đầy đủ phần protocol dùng đến, không tự coi handshake là đã có WebSocket production. Nếu cần thư viện transport, ghi dependency/lý do/runtime image/test vào decision log trước khi thêm; không đưa thêm framework hoặc Node service ngầm.

## Identity và quyền truy cập

- Browser kết nối `/cad-api/v1/events`; BE lấy account từ session cookie như HTTP, dùng `ownerId` nội bộ làm user room. `userId` là identity BE suy ra, không phải room FE tự khai báo.
- Validate session và Origin trước upgrade; browser WebSocket API không gửi được protection header tùy ý như fetch, nên không chỉ dựa vào `X-CAD-Request` cho handshake. Không để bearer/session token trong query string hoặc log.
- Nếu FE subscribe job IDs, BE kiểm owner của **từng job**; job/file/version của người khác trả lỗi không lộ trạng thái/tên. User-room message cũng phải được kiểm trước khi phát, không broadcast rồi để FE lọc.
- Logout/session hết hạn/revoke đóng kết nối hoặc hủy quyền nhận sự kiện kịp thời. User đổi tài khoản phải giải phóng socket/subscriptions cũ. Nhiều tab cùng user được phép có kết nối riêng, không bị coi là nhiều user.

## Contract đề xuất

Client: `subscribe`/`unsubscribe` danh sách job giới hạn; `resume` bằng cursor nếu được hỗ trợ. Server: `ready`, `subscribed` hoặc snapshot, `job.updated`, `resync-required`, `error`; dùng ping/pong/heartbeat để biết mất kết nối, không gửi GET job chỉ để giữ socket sống.

Ví dụ **event dự kiến**, không phải endpoint đã chạy:

```json
{
  "type": "job.updated",
  "schemaVersion": "job-events-v1",
  "eventId": "opaque-owner-cursor",
  "userId": "authenticated-owner-id",
  "jobId": "existing-job-id",
  "sourceVersionId": "immutable-version-id",
  "generation": 3,
  "revision": 12,
  "status": "succeeded",
  "updatedAt": "2026-10-27T09:00:00Z"
}
```

`generation`/`revision` là **field đề xuất**, cần thêm schema/migration và test, chưa có sẵn. Generation tăng khi rebuild/retry bắt đầu chu kỳ mới; revision tăng đơn điệu theo job, kể cả rebuild giữ nguyên job ID. Chốt chính xác semantics retry trước triển khai; không lấy timestamp đơn lẻ làm thứ tự chắc chắn.

Event chỉ chứa record nhỏ/trạng thái và lỗi đã làm sạch. Không chứa nguồn/geometry/artifact metadata lớn, password/cookie, log stack hoặc presigned URL. Sau terminal event hợp lệ, FE đọc job/report cần thiết một lần, lấy URL mới bằng API đã xác thực rồi tải trực tiếp MinIO.

## Persistence, thứ tự và race

1. Đăng ký sự kiện trước hoặc trong khi enqueue, chờ `ready/subscribed`, rồi đọc snapshot hiện tại để không lỡ job hoàn tất rất nhanh.
2. DB là nguồn authoritative. State mutation thành công rồi mới emit; không gửi `succeeded` khi report/tile chưa upload xong. Định danh event theo generation/revision; FE bỏ duplicate và event cũ.
3. Server hiện một process có thể có in-process fanout sau update; phải xử lý cửa sổ crash sau DB update nhưng trước emit bằng reconnect/resync. Nếu cần delivery liên tục qua nhiều instance, bổ sung event journal/outbox nhỏ có retention và sequence; không giả định in-memory bus tự fanout giữa containers.
4. Mongo chạy standalone hiện tại: không mặc định bật change streams như thể đã có replica set. Chọn rõ single-instance + snapshot recovery hay durable outbox fanout trước khi công bố hỗ trợ multi-instance.
5. Lưu record event nhỏ trong DB nếu chọn journal/outbox; metadata/artifacts vẫn ở MinIO. Cursor quá hạn phải trả `resync-required`, không hứa replay vô hạn.
6. Khi delete/file version thay active, subscription cũ được hủy hoặc đánh invalid; viewer/version modal/library cập nhật đúng bản, không chuyển active vì job của bản khác hoàn tất.

## FE và reconnect

- Một provider cho account, không một socket cho mỗi hàng file/tile. React StrictMode, route change và HMR không được nhân đôi kết nối/listener.
- `waitForJob` dùng subscription có AbortSignal và timeout; unsubscribe khi unmount/hủy chờ. Hủy chờ FE không tự có nghĩa cancel job BE.
- Reconnect bằng backoff có jitter và trần, hiện offline/reconnecting, resubscribe + snapshot khi nối lại. WebSocket open không chứng minh job còn chạy; timeout xử lý bằng resync/trạng thái rõ ràng.
- Bình thường không có polling lặp. HTTP snapshot có kiểm soát chỉ ở lần đăng ký, reconnect, tab resume hoặc tình huống phục hồi cụ thể; không giữ vòng 500 ms song song. Nếu proxy không hỗ trợ WS, hiển thị lỗi/retry rõ ràng, không âm thầm quay lại poll dày.
- Hoàn tất lúc viewer đang mở bản khác: cập nhật row đúng job, không tự thay file hiện tại. Rebuild cùng key phải invalidate cache bằng revision, tải URL mới và xử lý event stale của generation trước.

## Transport và giới hạn phải có

Giới hạn connection/user, message/subscription size, outgoing queue, idle timeout và slow consumer; ghi reason code không chứa secret. Với implementation stdlib: test masked client frames, length bounds, fragmented message, control frames, ping/pong, close, invalid UTF-8/opcode và disconnect giữa frame; không khóa worker bởi một socket chậm. Kiểm HTTP keep-alive/upgrade không phá signed upload và các response Content-Length hiện có.

## Gate nghiệm thu

- Hai account, nhiều tab: chỉ owner nhận đúng job; subscribe job ngoại lai bị chặn; logout/revoke không tiếp tục nhận event.
- Trường hợp queued → running → succeeded/failed; job hoàn tất trước subscribe; disconnect/restart trong lúc convert; duplicate/out-of-order event; reconnect lúc artifacts đã có; cursor hết hạn.
- Rebuild active/explicit version cùng job/key: generation mới không nhận terminal event cũ; library/modal/viewer cùng một trạng thái.
- Network thực tế không còn request job mỗi 500 ms; một socket/phiên tab; report/artifact tải đúng số lần, không lặp download khi nhận duplicate.
- Proxy Vite và cấu hình triển khai thật nâng cấp WS được; lỗi backend/proxy thể hiện rõ. Conversion subprocess không bị treo hoặc chết khi client ngắt kết nối.
- Có test transport/auth/reconnect, test FE lifecycle và live Network evidence đã làm sạch; cập nhật README/docs/capability sau khi đạt gate.
