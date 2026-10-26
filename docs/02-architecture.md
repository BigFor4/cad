# Kiến trúc dự kiến

> Audit 25/10/2026: đây là thiết kế tham chiếu ban đầu, chưa được triển khai
> toàn bộ. Kiến trúc account/storage đang chạy dùng trực tiếp Python converter,
> MongoDB và MinIO theo yêu cầu mới: [runbook hiện tại](cloud-storage.md),
> [mốc đã hoàn tất](finish/2026-10-25-account-storage-docker.md). C++/SQLite/facade
> trong phần thiết kế bên dưới không phải mô tả runtime hiện tại.

## Quyết định nền tảng

Core C++ tự viết chịu trách nhiệm DWG binary, object graph, hình học, phép đo, ghi DWG và diễn giải SVG path. Python standard library quản lý HTTP nội bộ, file, JSON/XML, job state, version, bundle, validation và gọi tiến trình core. Không dùng SDK CAD, converter executable, thư viện đọc DWG/DXF, framework HTTP hoặc bộ render SVG bên ngoài.

Compiler, CMake/build tools và test runner là công cụ phát triển, không phải converter. Việc dùng thư viện chuẩn Python/C++, OS filesystem/process/TLS là giả định đã ghi trong README. Ứng dụng CAD độc lập chỉ dùng kiểm tra kết quả ở QA, không được gọi trong production để convert. Tài liệu định dạng chỉ là tài liệu tham khảo.

```mermaid
flowchart LR
  UI[Frontend CAD hiện tại] --> BE[Backend facade: session / owner / version]
  BE --> API[Python API nội bộ viết mới]
  API --> JOB[SQLite job journal + local artifacts]
  JOB --> WORKER[Python worker supervisor]
  WORKER --> CORE[C++ executable viết mới]
  CORE --> DWG[DWG reader / writer]
  CORE --> GEO[Object graph / geometry / metrics]
  GEO --> SVG[SVG exporter / path interpreter]
  API --> MODEL[Canonical JSON / fidelity report]
  API --> DOWNLOAD[SVG / DWG / bundle / report]
```

Sơ đồ là thiết kế, chưa phải thành phần đã chạy. Worker không cần browser, Chromium, Node frontend, WAN hay token cloud.

## Phân tách module

| Module dự kiến | Nhiệm vụ | Biên giới kiểm chứng |
|---|---|---|
| `core/binary` | Bit reader/writer, integer/double encodings, bounds, CRC | Golden vectors + malformed buffer |
| `core/dwg/container` | Version dispatcher, headers, page/section maps, codec riêng DWG | Fixtures theo format, checksums, byte ranges |
| `core/dwg/objects` | Common headers, tables, dictionaries, entities, serializer registry | Type/version coverage + ownership/handle graph |
| `core/model` | Stable IDs, definition/occurrence, resources, source provenance | Model schema + semantic invariants |
| `core/geometry` | OCS/WCS/UCS, curves, matrices, bounds, numerical integration | Ground truth analytic và oracle CAD |
| `core/svg` | Geometry export, path tokenization, transforms, supported styles | W3C subset vectors + mapping fidelity |
| `service` | Python stdlib API, auth nội bộ, storage, job journal, XML/JSON | Contract + isolation + crash/restart |
| `adapters` | Giao tiếp facade và scene cache nếu cần | Contract app, không chứa parser CAD cũ |

Các thư mục trên được tạo khi implementation bắt đầu; lượt này chỉ chứa tài liệu/contracts/tools kiểm tra tài liệu.

## Pipeline import DWG

1. Facade kiểm tra phiên/owner và gửi byte stream đến service nội bộ; không cho worker tải URL do client tùy ý cung cấp.
2. Service lưu file tạm có giới hạn, tính SHA-256 khi stream, kiểm tra loại/signature/version, chuyển atomic sang kho immutable theo owner/drawing/version.
3. Ghi job `queued` trong SQLite; transaction chứa source hash, options hash, engine/schema version. DB/file được reconcile sau crash; không hứa atomic filesystem + SQL trong một transaction.
4. Worker claim bằng lease/fencing token rồi gọi subprocess C++; timeout có thể kill cả process tree, khác với interrupt không hiệu lực khi native call treo.
5. Core xác thực container, đọc sections/classes/maps, inventory mọi object, resolve graph, decode entity hỗ trợ. Unknowns làm giảm completeness thay vì biến mất.
6. Tạo canonical model, metrics/index, SVG và fidelity report vào staging directory. Không tự generate mọi artifact nặng nếu client chưa cần.
7. Kiểm tra invariants, hash outputs; publish bằng atomic rename + DB manifest. Job chỉ `succeeded` khi artifact/report đã bền vững; report có thể `partial` cho phân tích đọc.
8. Facade ánh xạ progress và `preparedDrawing`/download URLs tương ứng UI. Không coi model partial là đủ điều kiện strict DWG write.

## Pipeline export và chỉnh sửa

- Source version bất biến. Change set dùng `If-Match` và `baseVersionId`; thành công tạo version/job mới. Handle mới không làm thay đổi source entity identity cũ trong audit map.
- No-op có thể tải nguyên DWG gốc, báo `original-byte-copy`; chưa chứng minh writer hoạt động.
- Export DWG có thay đổi phải chạy serializer đầy đủ cho cấu trúc liên quan, resolve references, cập nhật maps/checksums, tự đọc lại và có report. Production validity không thay thế release interoperability tests.
- Strict là mặc định. Nếu gặp class/dependency chưa serialize an toàn, job thất bại với report. Chế độ geometry cho SVG ngoài và downgrade là lựa chọn khai báo rõ, không fallback ngầm.
- Không sửa/bind XREF vào file ngoài ngoài phạm vi revision đã khai báo; dependency graph có namespace riêng. Mọi file nguồn đính kèm được owner-authorize.

## Data precision và streaming

- Core lưu tọa độ bằng IEEE 754 double; JSON dùng số hữu hạn, không NaN/Infinity. Handle và ID là string để tránh mất 64-bit khi frontend dùng JS.
- Không dùng buffer Float32/render coordinates làm canonical source. Với tọa độ lớn, render dùng origin rebasing; ma trận chuyển đổi lưu riêng và đảo được khi không singular.
- Scene hiển thị là cache versioned, có thể giảm chi tiết. Entity queries/metrics luôn lấy từ native model.
- Danh sách lớn dùng cursor ổn định gắn version + filter; artifact lớn stream download, không base64 toàn file trong JSON.
- IPC C++/Python dùng own protocol: header version, frame type, length, bounded UTF-8 JSON metadata và payload binary tùy frame; Python `json` thực hiện JSON khi phù hợp. Nếu C++ emit JSON thì serializer escape/float phải viết và kiểm thử riêng; không ngầm thêm nlohmann/json.

## Job persistence

State machine dự kiến: `queued → running → succeeded | failed | cancelled`; `running → queued` khi lease hết và retry phù hợp. Retry tạo attempt có fencing token mới; state cũ không được publish artifact sau khi mất lease.

SQLite `sqlite3` tiêu chuẩn Python cho một host; transaction claim, heartbeat, retry backoff, max attempts, worker owner, artifact journal. Không đưa Redis/Celery/RabbitMQ vào baseline. Multi-host scheduling không được xem là đã giải quyết bằng SQLite file qua network share; cần thiết kế riêng nếu scale lên.

Retry chỉ cho transient I/O/worker exit thích hợp; unsupported version/entity, invalid CRC và semantic edit không hợp lệ không tự retry vô hạn. Cancel theo mốc an toàn rồi kill sau grace period; temp cleanup và trạng thái cuối idempotent.

Cache key: owner/tenant namespace + SHA-256 source + dependency hashes + engine build + schema version + options/policy hash. Không dùng tên file hay source hash đơn lẻ để chia sẻ dữ liệu giữa tenants.

## HTTP, auth và vận hành

- API chỉ mở private interface/loopback, qua facade hiện tại. Không công bố trực tiếp server stdlib ra Internet như một production server đã được kiểm chứng.
- API stdlib là hạng mục tự viết có giới hạn request/body/time/concurrency; HTTP parsing/TLS/load phải qua gate W13/W15. Có thể tận dụng gateway hạ tầng hiện hữu ở ngoài converter; nếu cả gateway cũng bị cấm cần re-estimate trước triển khai.
- Không tự phát minh thuật toán mật mã. Dùng TLS/`ssl`, HMAC/`hashlib`/`secrets` trong stdlib hoặc auth qua trusted private gateway hiện hữu; identity của owner chỉ lấy từ facade đã xác thực. Bearer nội bộ là phương án contract draft, chưa chốt protocol production.
- Chặn tải external XREF/image/font/URL; đường dẫn attachment được chuẩn hóa và giới hạn trong workspace job. XML không DTD/entities, không script/foreignObject/external refs, giới hạn nesting/path tokens.
- Core chạy quyền tối thiểu, CPU/RAM/file/time quotas. DWG decompression có giới hạn output và phép tính offset kiểm tra overflow. Windows Job Objects/Linux process groups và resource controls cần implementation theo OS; không thêm psutil ngầm.
- Logs có jobId/drawingId/versionId/build/attempt, không log byte drawing/token. Reports có issue IDs và handle/location đủ debug.
- Dự kiến một worker cho file lớn trước; benchmark rồi chỉnh concurrency. Không đặt SLA khi chưa có corpus.

## Kho dữ liệu local

Layout dự kiến: `data/<tenant>/<drawing>/<version>/{original.dwg,model.json,manifest.json,artifacts/,reports/}`; job scratch tách riêng. Path được tạo từ server IDs, không nối trực tiếp tên file client.

Retention giữ source/version theo policy ứng dụng; xóa drawing là workflow journaled, chỉ cleanup khi không job/reference đang dùng. Có backup/restore local, quota và reconciliation. Bundle ZIP dùng Python `zipfile`; tổng dung lượng giải nén/entry count/path traversal đều bị giới hạn.

DigitalOcean Spaces hiện có là storage của app cũ, không phải engine conversion. Service mới không cần nó. Nếu yêu cầu không còn bất kỳ cloud storage nào ở cả app, thực hiện nhánh storage migration riêng trong tài liệu 07.
