# Chạy HTTP reader service để BE gọi

> Cập nhật 25/10/2026: trang này hướng dẫn **offline disk adapter** với
> `--local-storage`. Backend account/MinIO và Docker hiện tại dùng
> [runbook cloud-storage](cloud-storage.md); không áp các lệnh raw upload/bearer
> của trang này cho FE đăng nhập. Các kết quả ngày 24/10 ở cuối trang là lịch sử.

Giao diện tài liệu tự viết: `http://127.0.0.1:8099/docs`. Runtime OpenAPI tại `/openapi.json` mô tả **10 operations** đang hoạt động, gồm document upload/lookup và conversion preflight/submit. `/openapi-proposal.json` giữ riêng thiết kế đầy đủ chưa triển khai. Docs có request console, cURL, upload raw bytes, JSON conversion và job/artifact lookup; token chỉ giữ trong memory. Không CDN/dependency UI. Sinh lại bằng `py tools/build_runtime_docs.py`. [Hướng dẫn conversion và giới hạn từng profile](20-conversion-runtime.md).

[Plan 21: file content hoặc URL](21-content-and-url-source-plan.md) bổ sung thiết kế URL import async: `POST /v1/documents/from-url` → poll import job → sourceVersionId → conversion. Endpoint URL **chưa có runtime**, chỉ có trong proposal (3 operations); docs UI phân biệt rõ hai cách, request/response/errors. Upload content hiện tại vẫn dùng raw bytes, Content-Length cố định.

Đã kiểm docs UI desktop/mobile và upload/poll/report bằng `node tools/smoke_docs.cjs` với QA Playwright/Chrome có sẵn; xem [kế hoạch và evidence live QA](18-live-fidelity-and-snap-test-plan.md). Converter runtime vẫn chỉ cần Python stdlib.

Offline adapter dùng Python 3.10+ standard library, không cài pip packages. Chạy module trực tiếp từ repo để log đi ra terminal/service manager; Ctrl+C dừng worker. Không tự cấu hình service manager, firewall hoặc production deployment.

```sh
python -m cad_native.server --local-storage
# Hoặc cấu hình qua biến môi trường; token lấy từ secret manager/environment riêng:
export CAD_HOST=127.0.0.1
export CAD_PORT=8099
export CAD_DATA_DIR=./data/service
export CAD_API_TOKEN='replace-with-a-long-random-service-secret'
python -m cad_native.server --local-storage --max-jobs 4 --job-timeout 900 --max-upload-mib 128
```

```powershell
$env:CAD_API_TOKEN = 'replace-with-a-long-random-service-secret'
py -m cad_native.server --local-storage --host 127.0.0.1 --port 8099
```

Chạy từ thư mục repo bằng Python 3.10+. Offline mode mặc định loopback, port 8099 và data ở `data/service/` đã gitignore. Bind ngoài loopback cần `CAD_API_TOKEN`; có thể chọn port/data-dir khác cho phiên offline riêng. Backend Docker account mode đã chạy Linux; không áp giới hạn WSL của phiên QA lịch sử cho image Docker hiện tại.

## Routes đã triển khai

| Method | Route | Chức năng |
|---|---|---|
| GET | `/healthz`, `/readyz` | Kiểm server/worker thread đang sống; public, không parse DWG |
| GET | `/v1/capabilities` | 13 header codes, 3 format có partial reader, limits và operations thật |
| POST | `/v1/drawings?svg=true` | Upload raw DWG bytes; trả HTTP 202 cùng job ID/statusUrl |
| POST | `/v1/documents?formatForm=DWG` | Upload source immutable; reader hiện có DWG/DXF/THREEJSVIEW |
| GET | `/v1/documents/{sourceVersionId}` | Metadata nguồn và SHA256 |
| POST | `/v1/conversions/preflight` | Kiểm cặp format/options, chưa kiểm toàn bộ nội dung |
| POST | `/v1/conversions` | Chạy một formatForm → formatTo, trả HTTP 202 |
| GET | `/v1/jobs/{jobId}` | `queued`, `running`, `succeeded`, `failed`; artifact URLs khi xong |
| GET | `/v1/jobs/{jobId}/artifacts/{name}` | Stream artifact đã hoàn tất, whitelist filenames |

Bearer bắt buộc ở `/v1/*` khi có `CAD_API_TOKEN`. Không có multipart, JSON server-path, URL fetch hoặc upload ZIP/resources trong adapter này. Upload một DWG nên XREF ngoài file được báo thiếu; CLI vẫn có `--resource-root` cho thư mục được cấp sẵn. Chưa triển khai strict export hoặc 39 operations của [draft OpenAPI](../contracts/openapi.json). HTTP không có tenant/owner model; BE phải giữ ánh xạ user → job và kiểm quyền trước khi proxy.

Upload cần `Content-Type: application/octet-stream` (hoặc `application/acad`, `image/vnd.dwg`) và `Content-Length` đúng; chunked bị từ chối. Với cURL `--data-binary @file`, độ dài được gửi tự động. AC1002/03/04/06/09/12/14/15/18/27 trả HTTP 422 `UNSUPPORTED_DWG_VERSION`, dù được nhận diện. AC1021/24/32 có thể nhận 202 nhưng job vẫn fail nếu CRC/container invalid.

```sh
curl -H "Authorization: Bearer $CAD_API_TOKEN" http://127.0.0.1:8099/v1/capabilities
curl -X POST 'http://127.0.0.1:8099/v1/drawings?svg=true' \
  -H "Authorization: Bearer $CAD_API_TOKEN" \
  -H 'Content-Type: application/octet-stream' \
  --data-binary '@E1 - Standard/ECS Symbols & Layers-init.dwg'
# Dùng statusUrl trong response 202, poll mỗi 1–2 giây:
curl -H "Authorization: Bearer $CAD_API_TOKEN" http://127.0.0.1:8099/v1/jobs/JOB_ID
curl -H "Authorization: Bearer $CAD_API_TOKEN" \
  http://127.0.0.1:8099/v1/jobs/JOB_ID/artifacts/inserts.json -o inserts.json
```

`JOB_ID` là placeholder, thay bằng `id` server trả về. Artifacts có `drawing.json`, `layers.json`, `blocks.json`, `inserts.json`, `report.json`, tùy chọn `preview.svg`. Dữ liệu lớn stream từ disk; không tải `drawing.json` gần một triệu object vào response job. Job không publish artifacts khi failed; gọi quá sớm trả 409 `MODEL_NOT_READY`. Không có runtime OpenAPI tự sinh; bảng trên và ví dụ dưới là contract adapter hiện tại.

## BE Node.js gọi thử

Node.js 18+ có `fetch`; ví dụ dùng Buffer, phù hợp file nhỏ/vừa. File lớn nên dùng stream kèm Content-Length và timeout phù hợp; không log service token.

```javascript
import { readFile } from 'node:fs/promises';

const base = process.env.CAD_CONVERTER_URL || 'http://127.0.0.1:8099';
const headers = { Authorization: `Bearer ${process.env.CAD_API_TOKEN}` };
const dwg = await readFile(localUploadPath); // path do BE quản lý và cấp quyền
const submitted = await fetch(`${base}/v1/drawings?svg=true`, {
  method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: dwg,
});
if (!submitted.ok) throw new Error(`CAD upload failed: ${submitted.status}`);
const accepted = await submitted.json();
// Lưu accepted.id kèm owner bên BE trước khi trả job cho client.
const deadline = Date.now() + 16 * 60_000;
let job;
while (Date.now() < deadline) {
  const response = await fetch(`${base}${accepted.statusUrl}`, { headers });
  if (!response.ok) throw new Error(`CAD job lookup failed: ${response.status}`);
  job = await response.json();
  if (job.status === 'failed') throw new Error(job.error.code);
  if (job.status === 'succeeded') break;
  await new Promise(resolve => setTimeout(resolve, 1500));
}
if (job?.status !== 'succeeded') throw new Error('CAD job polling timeout');
const reportUrl = job.artifacts.find(a => a.name === 'report.json').url;
const reportResponse = await fetch(`${base}${reportUrl}`, { headers });
if (!reportResponse.ok) throw new Error(`CAD artifact failed: ${reportResponse.status}`);
const report = await reportResponse.json();
// Đọc report.summary/graphIssues/svgPreview; succeeded không có nghĩa complete.
```

## Hạn mức và lỗi

### Khởi động: không cần requirements.txt

Riêng offline adapter chỉ dùng Python standard library, cần Python 3.10+; không cần `pip install` hoặc `requirements.txt`. Account mode cần dependencies trong requirements.txt. Với Git Bash: `python -m cad_native.server --local-storage`. Với PowerShell: `py -m cad_native.server --local-storage`.

Nếu có lỗi `Another service already owns this data-dir` hoặc `Cannot lock data directory`, một instance có thể đang giữ OS lock của `data/service`. Kiểm tra service đang chạy bằng `curl http://127.0.0.1:8099/healthz`, dùng instance đó hoặc Ctrl+C ở terminal đang chạy trước khi mở lại. Không xóa `.service.lock` khi process còn giữ khóa. Nếu không có instance nào, kiểm quyền thư mục; không mặc định cần chạy Administrator.

Muốn chạy hai instance độc lập, cần đổi **cả port và data-dir**, ví dụ:

```sh
python -m cad_native.server --local-storage --port 8100 --data-dir data/service-8100
```

Một subprocess worker; mặc định tối đa 4 request đang upload/queued/running tổng cộng. Quá hạn mức trả 429 `QUEUE_FULL`; file quá 128 MiB trả 413. Timeout job 900 giây; socket upload idle/read timeout 30 giây. Không hạn chế đầy đủ RAM, disk retention hoặc HTTP connection count bằng OS: cần hardening trước production.

Job/source/artifacts/logs lưu trong `CAD_DATA_DIR/{id}/`. Khởi động lại đánh dấu queued/running trước đó là failed `SERVICE_RESTARTED`; không tự retry. Chỉ chạy **một instance cho một data-dir**; OS file lock chặn instance thứ hai trước khi phục hồi jobs. Có thể giữ lâu dài job đã xong, nhưng chưa có API delete/quota/retention; dọn dữ liệu theo quy trình vận hành khi job đã kết thúc, không xóa job đang xử lý.

Lỗi HTTP trả `{error:{code,message}}`; đây là contract adapter nhỏ hơn draft. Các mã chính: 401 UNAUTHORIZED, 400 INVALID_OPTIONS/TRUNCATED_UPLOAD, 411 CONTENT_LENGTH_REQUIRED, 413 INPUT_LIMIT_EXCEEDED, 415 UNSUPPORTED_MEDIA_TYPE, 422 INVALID_DWG/UNSUPPORTED_DWG_VERSION, 429 QUEUE_FULL, 404 NOT_FOUND, 409 MODEL_NOT_READY. Lỗi parse sâu ở job: NATIVE_READ_FAILED, JOB_TIMEOUT, SERVICE_STOPPED, SERVICE_RESTARTED, WORKER_FAILED; chi tiết kỹ thuật lưu worker.log trên server, không trả filesystem path cho client.

Health không đảm bảo disk còn dung lượng, file hợp lệ hay decoder đầy đủ. `complete=false`, `autocadComparisonVerified=false` được trả rõ; xem [coverage](finish/11-corpus-results.md) và [roadmap](12-version-roadmap.md). Kiểm thử: `py -m unittest discover -s tests -v`; smoke thật qua `py tools/smoke_api.py --file "E1 - Standard/ECS Symbols & Layers-init.dwg"` khi server đang chạy.

## Kết quả kiểm tra 24/10/2026

22 tests đạt, gồm auth, format recognition/unsupported rejection, size/media/options/queue limits, corrupt native job không publish artifacts, path traversal, restart recovery và exclusive data-dir lock. Smoke HTTP thực tế bằng ECS đọc 12.788 object, 78 layer, tải report/layers/inserts và SVG 8.691.005 bytes hợp lệ XML; hash nguồn không đổi. Đã kiểm `sh -n run.sh` bằng WSL; chưa chạy server Linux từ script vì distro WSL hiện tại không có Python. Server thực tế đã chạy và kiểm qua Python Windows, không coi syntax check là nghiệm thu deployment Linux.
