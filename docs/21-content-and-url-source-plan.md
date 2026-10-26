# Plan 21 — nhận file content hoặc URL trước khi convert

> Audit 25/10/2026: U01–U06 còn mở. Đã có staging/immutable source trên MinIO
> trong account mode, nhưng chưa có endpoint download/import URL tùy ý hoặc
> kiểm thử parity/SSRF của plan này. Presigned artifact download không đóng U02.
> Việc ưu tiên hiện tại là [plan 22](22-ecs-layer-fidelity-repair-plan.md).

Ngày 24/10/2026. Bổ sung plan 19/20 theo yêu cầu mới nhất. **Đây là kế hoạch mở rộng nguồn vào; chưa triển khai URL downloader.** Giữ `formatForm`, `formatTo`, một request conversion một đích. Không thay codec hoặc dùng cloud conversion; URL chỉ là nơi tải file nguồn.

## 1. Hai cách nhận cùng một nguồn

| Trường hợp | API | Trạng thái |
|---|---|---|
| BE có Buffer/stream/file content | `POST /v1/documents?formatForm=DWG`, body raw bytes | Đã chạy cho DWG/DXF/THREEJSVIEW subset |
| BE có đường dẫn tải file | `POST /v1/documents/from-url`, JSON `url` + `formatForm` | Planning; runtime hiện trả 404 |
| Đã có nguồn immutable từ một trong hai cách | `POST /v1/conversions/preflight`, `POST /v1/conversions` | Đã chạy theo capabilities |

Hai cách đều trả về nguồn immutable có SHA256 và `sourceVersionId`. Conversion luôn dùng ID này; **không thêm `url` hoặc `content` vào conversion JSON**. Nhờ vậy có thể kiểm định/hash trước, dùng lại nguồn cho lần convert khác và giữ nguyên validator của plan 19. Không thêm endpoint single-call song song trong mốc này.

Content là bytes của file, kể cả UTF-8 SVG/PDF/DXF hoặc JSON snapshot khi codec có hỗ trợ. Không bắt buộc có file trên ổ cứng phía BE. Không bọc binary vào JSON/base64, chưa thêm multipart. Format keys đủ DWG/DXF/DWF/DWFx/SVG/PDF/THREEJSVIEW, nhưng chỉ reader/writer thực có trong capabilities được chạy. Nhận bằng URL không tự mở hỗ trợ codec còn thiếu.

## 2. Cách A — gửi content đang hoạt động

```sh
curl -X POST 'http://127.0.0.1:8099/v1/documents?formatForm=DWG' \
  -H 'Content-Type: application/octet-stream' \
  --data-binary '@drawing.dwg'
```

```js
// content có thể là Buffer đã nhận từ upload hoặc đọc từ storage của BE.
const uploaded = await fetch(`${CAD_URL}/v1/documents?formatForm=DWG`, {
  method: 'POST',
  headers: {'Content-Type': 'application/octet-stream', Authorization: `Bearer ${serviceToken}`},
  body: content
}).then(r => { if (!r.ok) throw new Error(`Upload HTTP ${r.status}`); return r.json(); });
```

HTTP yêu cầu Content-Length cố định, tối đa 128 MiB; Buffer/cURL tự xác định độ dài. Stream không biết size cần được BE spool/đếm trước; runtime chưa nhận chunked upload. Response 201:

```json
{"sourceVersionId":"11111111111111111111111111111111","formatForm":"DWG","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","bytes":767854,"immutable":true}
```

ID/hash/size trong examples là minh họa, không phải fixture thật. `GET /v1/documents/{sourceVersionId}` lấy lại metadata. Source bị sniff mismatch trả 422; codec nguồn chưa có cũng trả 422.

## 3. Cách B — gửi URL, tải content ở service (planned)

```http
POST /v1/documents/from-url
Content-Type: application/json
Authorization: Bearer <service-token>
```

```json
{
  "formatForm": "DWG",
  "url": "https://files.example.com/drawings/example.dwg",
  "filename": "example.dwg",
  "expectedSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
}
```

`formatForm` và `url` bắt buộc; `filename` chỉ là display name, tối đa 255 ký tự, không dùng làm path lưu trữ; `expectedSha256` tùy chọn, chính xác 64 ký tự hex thường. URL HTTPS tối đa 8192 ký tự. Query string của signed URL được giữ nguyên khi gửi request download. URL phải trả file bytes trực tiếp; link HTML/login/preview/share page không được tự scrape thành file. Không nhận client-defined headers/cookies, username/password trong URL hoặc service bearer chuyển tiếp; dùng signed URL khi storage riêng cần quyền truy cập.

JSON request tối đa 64 KiB như conversion request hiện tại. Ví dụ cURL dưới đây chỉ dành cho endpoint sau khi được triển khai; `url-source.json` chứa JSON trên:

```sh
curl -X POST 'http://127.0.0.1:8099/v1/documents/from-url' \
  -H "Authorization: Bearer $CAD_API_TOKEN" \
  -H 'Content-Type: application/json' --data-binary @url-source.json
# Poll statusUrl của response 202:
curl -H "Authorization: Bearer $CAD_API_TOKEN" \
  'http://127.0.0.1:8099/v1/jobs/22222222222222222222222222222222'
```

Endpoint không trả 201 trước khi tải xong; trả 202 sau khi kiểm request/policy/queue cơ bản:

```json
{"id":"22222222222222222222222222222222","kind":"source-import","status":"queued","phase":"queued","statusUrl":"/v1/jobs/22222222222222222222222222222222"}
```

Poll endpoint jobs dùng chung. Giữ status `queued` → `running` → `succeeded|failed`; field `phase` chi tiết `queued`, `downloading`, `validating`, `persisting`, `completed`, `failed`. Khi succeeded:

```json
{"id":"22222222222222222222222222222222","kind":"source-import","status":"succeeded","phase":"completed","sourceVersionId":"11111111111111111111111111111111","source":{"formatForm":"DWG","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","bytes":767854,"immutable":true},"artifacts":[]}
```

Không tạo sourceVersionId công khai khi download/validation chưa hoàn tất. Import job không có converted artifacts; BE lấy sourceVersionId để preflight/convert. URL hết hạn, upstream lỗi hoặc sai hash làm job failed và không sinh nguồn có thể convert. Retry bằng request mới; v1 không tự resume/retry, không deduplicate xuyên user bằng hash.

## 4. Conversion dùng chung

```json
{
  "sourceVersionId": "11111111111111111111111111111111",
  "formatForm": "DWG",
  "formatTo": "SVG",
  "mode": "geometry",
  "targetOptions": {"profile": "static-2d-subset", "paper": true}
}
```

Gửi JSON trên lần lượt tới `/v1/conversions/preflight`, `/v1/conversions`, poll job và tải artifact URL. Đổi đúng một `formatTo` cho mỗi lần export. Kết quả/capability/fidelity không được khác nhau chỉ vì cùng bytes đến từ upload hay URL. Không đổi extension rồi coi là convert.

## 5. Pipeline downloader phải triển khai

1. Validate JSON/duplicate keys, format enum, reader capability, service auth và queue/disk budget. Codec chưa có bị từ chối trước khi gọi upstream.
2. Parse URL bằng stdlib; chỉ HTTPS/443 mặc định. Từ chối scheme khác, credentials, fragment, control characters, host/port không hợp lệ. HTTP chỉ cân nhắc cấu hình deployment riêng, chưa thuộc gate đầu.
3. Validate từng DNS A/AAAA và destination theo policy; chặn loopback/private/link-local/multicast/unspecified/reserved/metadata endpoints, IPv4-mapped IPv6 và mixed public/private answers. Nếu có allowlist admin, áp dụng trước và sau DNS; wildcard phải kiểm ranh giới domain.
4. Kết nối tới IP đã kiểm, giữ TLS SNI/certificate hostname đúng và kiểm peer; không resolve lại vô kiểm soát sau validation. Không dùng default proxy từ environment/Windows registry; proxy nếu có phải là cấu hình riêng được kiểm soát.
5. GET, TLS verification luôn bật, `Accept-Encoding: identity`, không HEAD prerequisite. Chỉ chấp nhận final HTTP 200; 206/auth/HTML không phải file hợp lệ. Tối đa 3 redirects, resolve Location rồi lặp lại toàn bộ URL/DNS/peer checks; không downgrade HTTP, không tự truyền query/header bí mật qua host khác. Relative Location được phép sau validate.
6. Stream vào private temporary file trong data dir, hash khi ghi, giới hạn actual byte count dù thiếu/sai Content-Length hoặc upstream chunked. Reject non-identity Content-Encoding trong gate đầu; ZIP/resource bundles chưa thuộc endpoint này. Kiểm truncation/length mismatch.
7. Sniff bytes, kiểm format/version và expectedSha256 nếu có, dùng bounded reader hiện tại để kiểm structural validity; không coi Content-Type/extension là bằng chứng. Unsupported entity coverage vẫn ghi partial. Không expand XREF/font/URL nhúng ra mạng.
8. Atomic publish immutable source metadata chỉ sau khi qua validation; cleanup file tạm khi fail/timeout/restart, release slot một lần, bảo vệ quota/disk-full. Conversion worker kiểm lại source SHA như luồng upload.

Giá trị cấu hình dự kiến: download tối đa 128 MiB (hoặc thấp hơn upload quota), connect/DNS budget 10s, idle read 15s, toàn bộ download/redirect 120s. Thời gian queue tách khỏi download deadline; downloader có subprocess watchdog để chặn cả DNS/TLS/read bị treo, tổng validation chịu job timeout hiện tại. Không cho client nâng quota/timeout qua request. Download và parse chia sẻ bounded job slots; tối đa 4 outstanding mặc định, không tạo thread/process vô hạn.

URL đầy đủ/signed query chỉ giữ trong bộ nhớ worker/queue, không đưa vào job response, logs, cURL tự sinh, report, traces hoặc document metadata. Restart đánh dấu source-import đang dở failed với code rõ ràng; client submit lại, không cần lưu URL bí mật vào request.json. Exception upstream phải được chuyển thành mã lỗi đã lọc, không stringify URL. BE vẫn quản ownership source/job; import URL dùng cùng service auth, không mở public anonymous fetch proxy.

Policy DNS/redirect dựa trên [OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html). Python có handler cho nhiều scheme, redirect và proxy tự động, nên cần transport riêng có kiểm soát thay vì gọi mặc định: [Python urllib.request](https://docs.python.org/3.14/library/urllib.request.html). Đây là lựa chọn thiết kế của dự án, không sao chép implementation.

## 6. Lỗi và trạng thái HTTP dự kiến

| HTTP | Code / trường hợp |
|---|---|
| 400 | INVALID_JSON, INVALID_SOURCE_REQUEST, INVALID_SOURCE_URL; thiếu/sai key, URL/sha sai cú pháp |
| 401 | UNAUTHORIZED, service bearer thiếu/sai |
| 413 | INPUT_LIMIT_EXCEEDED cho JSON đầu vào; stream quá lớn thành job failed DOWNLOAD_TOO_LARGE |
| 415 | UNSUPPORTED_MEDIA_TYPE, body URL endpoint không JSON |
| 422 | UNSUPPORTED_CONVERSION, SOURCE_URL_BLOCKED khi phát hiện trước enqueue |
| 429 | QUEUE_FULL / admission quota |
| 503 | SOURCE_URL_IMPORT_DISABLED hoặc storage/worker không sẵn sàng |
| 202 | Đã enqueue, chưa bảo đảm tải hoặc convert thành công |

Sau 202, GET job trả HTTP 200 với `status: failed`, `error: {code,message}` cho DOWNLOAD_DNS_FAILED, SOURCE_URL_BLOCKED (DNS/redirect/peer), DOWNLOAD_TLS_FAILED, DOWNLOAD_TIMEOUT, DOWNLOAD_REDIRECT_LIMIT, DOWNLOAD_HTTP_ERROR, DOWNLOAD_TOO_LARGE, DOWNLOAD_TRUNCATED, DOWNLOAD_ENCODING_UNSUPPORTED, SOURCE_FORMAT_MISMATCH, SOURCE_HASH_MISMATCH, INVALID_SOURCE_OR_GEOMETRY, STORAGE_LIMIT_EXCEEDED, SOURCE_IMPORT_INTERRUPTED. Không trả retroactive HTTP 4xx/5xx cho POST đã accepted. Record lỗi chỉ có upstream status nếu cần, không có URL/query/headers bí mật.

## 7. API docs và capabilities gate

- Runtime OpenAPI giữ 10 operations; mô tả raw content và link kế hoạch URL, không khai endpoint chưa có là implemented.
- Proposal OpenAPI thêm `/v1/documents/from-url`, typed request/import-job/error schemas, examples và các response ở trên. Conversion full-fidelity proposal vẫn tách riêng khỏi runtime subset.
- Docs UI có hai luồng song song, request/response mẫu và nhãn URL **PLANNING · CHƯA EXECUTE**. Không phát network tới URL người dùng khi chỉ xem docs.
- Khi code đạt gate: chuyển operation sang runtime, thêm `sourceIngestion.content`/`sourceIngestion.url` với enabled/schemes/limits/auth policy trong capabilities, bật UI URL console; tăng runtime operation count và tests đồng thời. Default remote fetch disabled cho tới khi cấu hình policy xong.
- Không ghi đè tài liệu audit/finish cũ. Hướng dẫn runtime giữ rõ phần đã chạy, phần planned.

## 8. Checklist triển khai tuần tự và nghiệm thu

- [x] U00 — Plan, request/job/error contract và UI docs cho hai cách vào; chỉ phần planning được hoàn tất ở mốc này.
- [ ] U01 — Refactor shared source staging/hash/validation/atomic publish để raw bytes và URL không lệch behavior; giữ backward compatibility upload hiện tại.
- [ ] U02 — Transport HTTPS có URL/DNS/peer/redirect policy, không proxy ngầm; quota/timeout/watchdog; secrets chỉ trong memory.
- [ ] U03 — Source-import jobs, state/phase/result sourceVersionId, restart cleanup và errors; integrate slots/auth/capabilities.
- [ ] U04 — Dùng cùng sourceVersionId để preflight/convert mọi pair đang hỗ trợ; không thay enum/target validator, không tự mở codec.
- [ ] U05 — Bật runtime OpenAPI/console URL sau tests; cập nhật examples BE Buffer và URL polling, docs mobile/desktop, checklist/finish evidence.
- [ ] U06 — Regression thực: cùng fixture bytes qua content và HTTPS URL phải cùng source hash, layer/geometry/metrics/target semantics; file không bị sửa. Artifact không bắt buộc byte-identical nếu sourceVersionId/jobId khác.

Test U02/U03: DNS rebinding/mixed A-AAAA, redirect sang private host, redirect loop/limit, encoded IP/userinfo/file scheme, TLS failure, proxy-env, signed URL expired, upstream 401/403/404/500/HTML, chunked/unknown size, giả Content-Length, disconnect giữa chừng, timeout/slow stream, compressed response, hash mismatch, disk-full, queue-full, process restart và cleanup. Dùng isolated fake transport/HTTPS fixture server cho test; không nới policy production để chấp nhận loopback.

Live browser U05: upload file thật → preflight → convert → artifact; URL fixture được phép → quan sát phases → source ID → convert cùng formatTo → so sánh metrics/render. Verify không lộ signed URL trong console error/response/screenshot/log và không có nút Execute cho endpoint chưa implemented. Snapshot THREEJSVIEW gửi raw JSON bytes dùng cùng kiểm tra. [Checklist tổng](IMPLEMENTATION_STATUS.md).
