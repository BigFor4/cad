# T08 — Convert file lớn có checkpoint, progress, socket và cron 5 phút

**Trạng thái / ưu tiên:** `todo` / P0 backend.

**Mục tiêu:** file lớn không còn là một subprocess “được ăn cả, ngã về không”. Converter ghi nhận từng bước/batch đã xong vào DB, chạy tiếp từ checkpoint khi API/worker bị restart, FE thấy tiến độ thật và nhận thông báo qua socket khi hoàn tất. Nguồn upload vẫn immutable; không đưa geometry lớn vào MongoDB.

## 1. Hiện trạng có bằng chứng

| Thành phần | Hiện tại | Hệ quả |
|---|---|---|
| `CloudStore.run()` (`cloud.py:543-608`) | Tải source → spawn một tiến trình `cad_native convert` → chờ → upload toàn bộ artifact → `finish('succeeded')` | Không có trạng thái trung gian; chết giữa chừng phải làm lại từ đầu |
| Worker (`cloud.py:479-517`) | `find_one_and_update` lease 60s, renew mỗi 10s, tối đa 3 attempts; `reconcile()` đánh failed job quá hạn | Có fencing/lease tốt để tái sử dụng, nhưng không có checkpoint/resume |
| `public_job()` | Chỉ trả status/artifact/error; không có progress | FE chỉ biết queued/running, không biết đang đọc/parse/compile |
| `notify_job()` (`cloud.py:454-459`) | Event chỉ có `status`, `generation`, `revision` | Socket không báo được tiến độ/hoàn tất theo bước |
| Converter progress | `reader.read_drawing(progress=...)` báo `section`/`objects`; `large_view.write_large(progress=...)` báo `display`/`tile`; CLI `convert` chưa truyền callback | Đã có tín hiệu tiến độ nhưng bị bỏ; không có file/DB để resume |
| Local `Store` (`server.py:79-85`) | Restart đánh `failed` mọi job queued/running | Ngoài scope resume ban đầu; phải ghi rõ |
| FE `waitForJob` | Nhận event rồi GET snapshot; `NativeProgress.stage` chỉ có uploading/preflight/queued/running/downloading/ready | Loading chưa có phần trăm/stage thật; notification chỉ là message hiện có |
| Timeout | `timeout=900s` cho cả job | File lớn có thể vượt; không có budget theo stage |

Kết luận: **không có checkpoint/resume/progress runtime**; có sẵn lease, revision, reader progress và tiling để mở rộng.

## 2. Phạm vi và nguyên tắc

### 2.1 Phạm vi bắt buộc của bản đầu

- Account mode `CloudStore` + `cad-native-converter` Python hiện tại.
- Đích `THREEJSVIEW`, đặc biệt nhánh large `/` tiled (`large_view.write_large`) vì đây là case chậm nhất (Vinmec ~57.9 MB, ~890k source entities theo báo cáo 27/10).
- Job đã `queued/running` bị gián đoạn bởi API restart/kill; resume từ checkpoint gần nhất.
- FE loading/notification qua socket + HTTP snapshot, không polling dày.

### 2.2 Chưa hứa trong bản đầu

- Resume giữa lúc **parse DWG** nếu reader chưa có offset/segment ổn định. Bản đầu checkpoint **sau khi parse** và **sau từng batch compile/tile**; parse lỗi/restart trước checkpoint đầu tiên sẽ chạy lại parse. Muốn chia nhỏ parse phải mở task riêng cho reader offsets và chứng minh tính đúng.
- Resume cho SVG/PDF/DXF ở mọi bước; bản đầu có thể chỉ checkpoint compile, còn writer cuối vẫn một pass. Nếu format đó cần, mở rộng sau khi contract ổn định.
- Multi-instance broker/durable event log. Cron/sweep chạy trong process hiện tại; nếu deploy nhiều replica, cần khóa DB/lease hiện có hoặc scheduler ngoài, không giả định fanout.
- Local `Store` không có Mongo; không giả lập DB. Có thể thêm checkpoint file sau, ngoài scope.
- API hủy job thật. “Dừng chờ” của FE vẫn chỉ hủy chờ; worker tiếp tục.

## 3. Kiến trúc đề xuất

```text
POST /v1/conversions
        │
        ▼
  jobs (Mongo) status=queued, revision=1
        │  worker lease/attempt
        ▼
  downloading ──> reading ──> parsing ──> compiling(batch i/n) ──> writing(tile i/n) ──> publishing
        │              │           │              │                      │
        └──────────────┴───────────┴──────────────┴──────────────────────┘
                    job_checkpoints (Mongo, record nhỏ)
                    checkpoints/{job}/{generation}/... (MinIO, payload lớn)
        │
        └── job.updated {status, phase, progress, generation, revision}
                    │
                    ▼
             FE: loading %, notification, library refresh
```

### 3.1 Nguồn sự thật và khóa idempotency

- Nguồn: `sourceKey` + `sourceSha256` bất biến.
- Request: `requestHash` (đã có) + `generation` (rebuild) + `attempt`/`leaseToken` (fencing).
- Checkpoint key: `{sourcePrefix}/derived/{formatTo}/checkpoints/{jobId}/{generation}/{stage}/{batchIndex}.json` (và payload `.bin/.json.gz` nếu cần).
- Mọi batch key chứa `jobId/generation/sourceSha256/requestHash`; checkpoint không hợp lệ nếu bất kỳ hash nào khác.
- Chỉ worker giữ lease hiện tại được ghi checkpoint/publish; trước publish kiểm lại `{id, attempt, status:'running'}` như `owned()` hiện có.

### 3.2 Ghi checkpoint

Một checkpoint là record nhỏ, ghi sau khi batch đã hoàn tất và output đã đóng/atomic:

```json
{
  "schemaVersion": "cad-checkpoint-v1",
  "jobId": "hex",
  "generation": 1,
  "attempt": "lease-token",
  "sourceSha256": "hex",
  "requestHash": "hex",
  "formatTo": "THREEJSVIEW",
  "stage": "compiling",
  "batchIndex": 12,
  "batchCount": 64,
  "unit": "entities",
  "completed": 192000,
  "total": 890000,
  "objectKey": "…/checkpoints/…/batch-0012.json.gz",
  "objectSha256": "hex",
  "createdAt": "ISO-8601",
  "resumeCount": 0
}
```

Quy tắc:

1. Ghi output batch vào file tạm, fsync/close, tính hash, upload MinIO, rồi mới insert checkpoint Mongo. Không ghi checkpoint trước khi object tồn tại.
2. Insert/upsert theo unique index `(jobId, generation, stage, batchIndex)`; checkpoint trùng là idempotent, không tạo bản ghi mới.
3. Cập nhật `jobs.progress` (summary) cùng một thao tác Mongo với checkpoint khi có thể; nếu không, coi checkpoint là nguồn, summary chỉ cache.
4. Giữ checkpoint của generation cũ để debug/rebuild? Mặc định giữ generation hiện tại + 1 gần nhất; cleanup theo retention, không xóa source/artifact đang dùng.
5. Khi job `succeeded`/`failed`/source deleted: đánh dấu checkpoint `obsoleteAt` hoặc xóa theo retention; không để orphan vô hạn.
6. Mongo hiện là standalone: **không giả định multi-document transaction**. Checkpoint record là nguồn; `jobs.progress` có thể lệch vài giây. Crash sau khi upload MinIO nhưng trước insert Mongo để lại object orphan; cleanup/sweep xử lý, không publish từ orphan. Crash sau insert nhưng trước update summary thì resume đọc checkpoint, không đọc summary.

### 3.3 Progress contract

Thêm vào job doc:

```json
{
  "progress": {
    "phase": "parsing|compiling|writing|publishing",
    "stage": "objects|display|tile|upload",
    "completed": 192000,
    "total": 890000,
    "unit": "objects|entities|tiles|bytes",
    "percent": 21.6,
    "attempt": "lease-token",
    "resumable": true,
    "resumedFrom": { "stage": "compiling", "batchIndex": 11 },
    "updatedAt": "ISO-8601"
  }
}
```

- `phase`/`stage` là enum ổn định; message hiển thị lấy từ i18n FE, không gửi chuỗi tiếng Anh tự do làm label.
- `percent` chỉ là tiện ích; FE không được coi 100% là xong nếu `status` chưa `succeeded`.
- `public_job()` trả `progress` (và `resumeCount`, `phase` nếu cần); event `job.updated` mang cùng object rút gọn.
- Throttle event progress: tối đa 1 event/2s hoặc mỗi 2% (chọn một); luôn phát terminal event (`succeeded/failed`) ngay. Không tăng `revision` cho mỗi batch nếu chỉ là progress; revision dành cho state transition quan trọng, tránh FE invalidate quá nhiều. Nếu cần revision cho progress, dùng `progressRevision` riêng.
- HTTP snapshot sau reconnect là nguồn chính thức; event có thể mất, không cần replay từng batch.

### 3.4 Batch và checkpoint stages

| Stage | Đơn vị | Checkpoint | Ghi chú |
|---|---|---|---|
| `downloading` | bytes | Sau khi tải + verify SHA | Không cần lưu source lần nữa; source đã ở MinIO |
| `reading` | section/objects | Có thể ghi progress, **không** checkpoint resume | Reader hiện một pass; chỉ báo tiến độ |
| `parsing` | objects/entities | Checkpoint sau parse nếu scene/packet trung gian được serialize | Nếu scene quá lớn, chỉ checkpoint metadata + tile index; không ép vào Mongo |
| `compiling` | tile/entity batch | Sau từng batch/tile đã ghi | Batch size cấu hình, ví dụ 5k–20k entities hoặc 1 tile; đo để chọn |
| `writing` | tile/file | Sau từng tile ghi xong | Large tiled path: ghi tile ra destination/MinIO ngay, không giữ tất cả temp đến cuối |
| `publishing` | artifact | Sau từng artifact upload + metadata | Chỉ `succeeded` khi tất cả required artifact + report/metrics đã có |

**Large tiled path**: `large_view.write_large` đã gom theo tile và có callback `tile`. Cần:

- Truyền callback từ CLI/`conversion.convert` xuống `write_large` (hiện `convert` gọi không có progress).
- Ghi mỗi tile ra checkpoint/destination ngay sau khi tạo; nếu crash, tile đã xong không mất.
- Lưu index tile + hash vào checkpoint; resume bỏ qua tile index đã có, kiểm hash trước khi dùng.
- `view.cadview` overview cuối chỉ được publish khi tất cả tile bắt buộc đã xong; nếu không, job `failed` với omission rõ, không publish view thiếu tile như bản đầy đủ.

**Non-tiled path**: batch compile entity; final writer có thể vẫn cần toàn bộ scene. Bản đầu chỉ checkpoint sau khi writer ghi xong (một checkpoint cuối) nếu không thể chia; ghi rõ `resumable=false` cho các stage đó. Không tuyên bố resume nếu artifact cuối chưa được kiểm.

### 3.5 Resume flow

```text
worker claim job
  └─> load latest valid checkpoint for generation
        ├─ checkpoint.stage == publishing: verify artifacts, finalize
        ├─ checkpoint.stage == writing: reuse completed tiles, continue next tile
        ├─ checkpoint.stage == compiling: reuse completed batches, continue
        ├─ checkpoint.stage == parsing: reuse scene blob nếu hash hợp lệ, else reparse
        └─ no checkpoint: start from downloading/reading
  └─> validate source/request/generation/attempt
  └─> mark progress.resumedFrom; increment resumeCount
  └─> continue; on success publish; on failure leave checkpoint for next attempt
```

- Nếu checkpoint object mất/hỏng/hash lệch: bỏ checkpoint đó, thử checkpoint trước; nếu không có, restart stage hiện tại. Ghi log reason, không publish dữ liệu nghi ngờ.
- Nếu source hash/request hash/generation khác: checkpoint stale, không dùng; job mới/rebuild phải bắt đầu generation mới.
- Nếu attempt cũ không còn lease: không được ghi/publish; worker mới có thể resume.
- Nếu job đã `failed` nhưng `resumable=true` và `resumeCount < max`: sweep có thể requeue (xem 3.6).
- Nếu job `failed` do lỗi input/codec (không phải interrupted): không retry vô hạn; chỉ retry lỗi hạ tầng/lease.

### 3.6 Cron/sweep 5 phút

Hiện worker loop đã reclaim job `running` có lease hết hạn mỗi ~1s. Đó là fast path; sweep 5 phút là **safety net** cho:

- job `running` bị kẹt với progress/checkpoint cũ nhưng lease còn hạn (ví dụ process treo, clock/lease renewal lỗi);
- job `failed` do `WORKER_INTERRUPTED`/`SERVICE_RESTARTED` nhưng còn checkpoint;
- job `queued` quá lâu không được claim do worker chết;
- kiểm tra orphan checkpoint/artifact (không xóa dữ liệu đang dùng).

Đề xuất:

```text
CAD_RESUME_SWEEP_SECONDS=300   # mặc định 5 phút
CAD_RESUME_STALE_SECONDS=120   # progress/lease cũ hơn ngưỡng
CAD_RESUME_MAX=3               # số lần resume tối đa
```

`resume_sweep()` chạy:

1. Ngay khi `CloudStore` start (sau khi indexes sẵn sàng) — phục hồi restart ngay, không chờ 5 phút.
2. Định kỳ mỗi 300s trong thread riêng hoặc cuối worker loop, dùng `stopping.wait(300)`.
3. Query có index:
   - `status='running'`, `leaseUntil < now`, `progress.resumable=true`, `resumeCount < max`;
   - `status='failed'`, `error.code in ('WORKER_INTERRUPTED','SERVICE_RESTARTED','CONVERSION_FAILED')` + checkpoint + `resumable`, `resumeCount < max` (chỉ lỗi hạ tầng, không lỗi codec);
   - `status='queued'`, `queuedAt < now - stale`, chưa có lease.
4. Với mỗi job, atomic update `status='queued'`, reset `attempts`, `resumeCount+1`, `queuedAt`, `resumedFrom`, `$inc revision`; dùng điều kiện `status`/`resumeCount` để tránh hai sweep/worker cùng nhặt.
5. Không reset `attempts` mù quáng: nếu job đã thử quá nhiều lần do lỗi codec, đánh `failed` terminal và giữ checkpoint để điều tra.
6. Ghi log một dòng/job đã resume, không chứa token/presigned URL. Metrics: `resumed`, `exhausted`, `checkpointInvalid`, `orphanCheckpoints`.

Tại sao không cron OS/Docker riêng: stack hiện tại chạy API + worker trong một Python process; thêm service mới làm tăng vận hành và có thể vi phạm quyết định “không thêm Node service”. Nếu deployment cần scheduler ngoài, có thể expose cùng function qua CLI/route nội bộ sau; plan này không thêm dependency.

### 3.7 Timeout và cancellation

- `timeout=900s` hiện là tổng job. File lớn có thể vượt; T08 cần budget theo stage (download/read/compile/write/publish) và config, nhưng không tự tăng vô hạn.
- Nếu stage vượt budget: dừng subprocess, giữ checkpoint, đánh `failed` với `resumable=true` và reason `STAGE_TIMEOUT`; sweep có thể resume nếu còn budget.
- Chưa có API hủy job; “Dừng chờ” chỉ abort FE. Không thêm cancel endpoint trong task này trừ khi người dùng yêu cầu; nếu thêm phải định nghĩa worker nhận signal và checkpoint.
- Khi `stopping` (API shutdown): gửi terminate/kill subprocess như hiện tại, ghi checkpoint cuối nếu kịp; job để `running`/lease hết hạn cho sweep, không đánh failed ngay nếu còn checkpoint. Local Store vẫn giữ hành vi failed; ghi rõ.

## 4. Thay đổi code dự kiến

| File/module | Thay đổi |
|---|---|
| `cad_native/cloud.py` | `job_checkpoints` index; `progress` trong job; `resume_sweep`; `run()` nhận/ghi checkpoint; `public_job`/`notify_job` thêm progress; publish theo stage |
| `cad_native/server.py` | `ARTIFACTS`/route giữ nguyên; local Store ghi rõ không resume; health/readiness thêm sweep thread sống |
| `cad_native/conversion.py` | `convert(..., progress=None)`; truyền callback xuống `write_large`; thêm stage/batch hooks hoặc module `resumable.py` |
| `cad_native/large_view.py` | Ghi tile ngay, callback sau mỗi tile; index/hash; resume bỏ qua tile đã có; không giữ toàn bộ temp |
| `cad_native/__main__.py` | `convert --progress-file <path>` (worker đọc) hoặc `--checkpoint-dir`; không đưa credentials vào CLI |
| `cad_native/reader.py` | Giữ progress hiện có; chưa hứa resume giữa parse; ghi rõ limitation |
| `cad-native-view/src/types/converter.ts` | `NativeJob.progress`; `NativeProgress` phase/stage/percent; enum mới |
| `cad-native-view/src/lib/jobEvents.ts` | `JobEvent.progress`/phase; validate/ignore malformed |
| `cad-native-view/src/lib/cadNativeClient.ts` | `waitForJob` map progress; onProgress; không polling; timeout/resync |
| `cad-native-view/src/App.tsx`/`AccountApp.tsx` | loading overlay hiển thị %, stage; notification terminal một lần; library refresh |
| `src/i18n/*` | key progress/notification/checkpoint (T09) |
| `contracts/*`, `web/docs` | cập nhật schema/protocol sau khi runtime chạy; không mô tả trước là đã có |
| `README.md`, `.env.example`, `compose.yaml` | hướng dẫn/env `CAD_RESUME_SWEEP_SECONDS`, `CAD_RESUME_STALE_SECONDS`, `CAD_RESUME_MAX`, checkpoint retention, giới hạn |

### 4.1 API/contract chi tiết

- `GET /v1/jobs/{id}` trả thêm:

```json
{
  "status": "running",
  "progress": {
    "phase": "compiling",
    "stage": "tile",
    "completed": 12,
    "total": 64,
    "unit": "tiles",
    "percent": 18.75,
    "resumable": true,
    "resumedFrom": {"stage": "compiling", "batchIndex": 11}
  },
  "resumeCount": 1
}
```

- `job.updated` event:

```json
{
  "type": "job.updated",
  "schemaVersion": "job-events-v1",
  "jobId": "hex",
  "sourceVersionId": "hex",
  "status": "running",
  "phase": "compiling",
  "progress": {"completed": 12, "total": 64, "unit": "tiles", "percent": 18.75, "resumable": true},
  "generation": 1,
  "revision": 3
}
```

- Không đưa `checkpointKey`, presigned URL, token, source path vào event.
- `capabilities.jobEvents` thêm `progress: true`, `resume: 'checkpoint-v1'`; không đổi transport.
- Backward compatibility: job cũ thiếu `progress` → FE hiển thị stage suy ra từ status như hiện tại; không crash.

## 5. FE loading/notification

### 5.1 Loading

- `NativeProgress.stage` mở rộng: `uploading | preflight | queued | running | downloading | reading | parsing | compiling | writing | publishing | ready`.
- Trong overlay: stage label localized + thanh/percent nếu `total>0`; nếu `resumable` và `resumedFrom`, hiện “Đang tiếp tục từ bước…”.
- `waitForJob` nhận event progress và GET snapshot; không tạo timer poll. Khi reconnect, snapshot lấy progress hiện tại; nếu event đến trễ, bỏ qua nếu `progress.updatedAt/revision` cũ hơn state.
- `percent` không được giảm trong cùng attempt; nếu server reset stage do reparse, hiện “Đang làm lại bước đọc” thay vì progress nhảy lùi im lặng. Có thể dùng `attempt`/`resumedFrom` để phân biệt.

### 5.2 Notification

- Khi job terminal `succeeded`: notification localized “Chuyển đổi hoàn tất” + filename/format; nếu viewer đang mở đúng job và không dirty, auto reload như D01 hiện có; nếu dirty, chỉ thông báo (không mất edit).
- Khi `failed`: notification lỗi + job id ngắn; không dump raw worker log/token.
- Chỉ notify một lần cho mỗi terminal event; dedupe theo `jobId + generation + revision`.
- Không thêm browser Notification API/push trong scope; dùng banner/status hiện có. Nếu cần toast riêng, tái sử dụng `message`/error banner để tránh hệ thống notification thứ hai.
- Library/list refresh qua `library.updated` hoặc snapshot sau terminal; không refresh toàn bộ mỗi progress event.

## 6. Kiểm chứng

### 6.1 Unit/integration converter

- Checkpoint manifest validate: thiếu field/hash/sai generation → reject; object mất → fallback checkpoint trước.
- Resume sau `compiling` batch N: assert batch 0..N không chạy lại, batch N+1 chạy; artifact tile hash khớp.
- Resume sau `writing` tile N: không ghi lại tile đã có; overview chỉ publish khi đủ tile.
- Stale attempt: worker cũ không publish/ghi checkpoint; worker mới thắng lease.
- Source/request hash đổi: không dùng checkpoint cũ; job mới bắt đầu.
- Sweep: job running lease hết hạn + checkpoint → queued/resumed; job failed do interrupted + checkpoint → queued; lỗi codec không retry vô hạn; hai sweep không nhân đôi.
- Mongo/MinIO: checkpoint object + record atomic-ish, orphan cleanup; không lưu payload lớn trong Mongo (kiểm document size < giới hạn).
- Timeout stage: checkpoint giữ, job failed resumable, sweep resume đúng.

Dùng DB/bucket QA riêng như test cloud hiện có; không dùng dữ liệu người dùng. Có thể tạo fixture lớn tổng hợp từ snapshot/entity lặp, không cần file CAD thật cho unit; integration dùng file lớn có quyền.

### 6.2 FE

- Unit: `jobEvents` parse progress; `cadNativeClient.waitForJob` map stage/percent, dedupe event, reconnect snapshot, timeout.
- Playwright: fake WS/job snapshot → loading hiện phase/percent; terminal → notification + library refresh; reconnect → snapshot không nhảy sai; failed → error localized.
- Không có polling job dày; Network chỉ GET snapshot khi ready/reconnect/terminal cần thiết.
- 9 locale cho stage/notification/error; CJK không tràn loading card.

### 6.3 Performance/large file

- Ghi baseline trước khi sửa trên cùng file/version/ROI: thời gian từng stage, time-to-first-progress, tổng thời gian, RAM/CPU, số tile/artifact. Không dùng số cũ trong docs làm baseline mới.
- Không tuyên bố “nhanh hơn” nếu chưa đo; mục tiêu chính là **resume được** và **quan sát được**. Overhead checkpoint mục tiêu thấp (ví dụ <5% nếu khả thi); nếu vượt, ghi số thật.
- Kiểm 2 lần chạy cùng input cho cùng artifact semantic/hash (nếu hash không deterministic do metadata thời gian, ghi rõ khác biệt).
- Kiểm restart thật: kill API giữa compile, start lại, quan sát sweep/resume, job cuối `succeeded`, không mất tile, source SHA không đổi.
- Kiểm file nhỏ: checkpoint overhead không đáng kể; có thể bypass checkpoint dưới ngưỡng.

### 6.4 Acceptance / evidence

- File lớn: job chạy qua nhiều batch; progress event/HTTP snapshot có phase/completed/total; FE loading đúng.
- Kill/restart API sau checkpoint: job tự resume từ batch kế tiếp (hoặc stage đã ghi), không chạy lại toàn bộ; job cuối `succeeded`; artifact/report đủ; source SHA/version giữ nguyên.
- Không có hai worker cùng publish; stale attempt bị chặn; checkpoint hỏng không publish dữ liệu sai.
- Cron 5 phút thấy trong log/config; startup sweep chạy ngay; không cần cron OS mới.
- Socket terminal event đến một lần; FE notification localized; reconnect snapshot đúng; không polling dày.
- 9 locale; docs/capabilities chỉ mô tả `progress/resume` sau khi gate pass.
- Evidence: log sạch (không token/URL ký), JSON checkpoint/progress, ảnh loading/notification, số đo stage, source SHA/version/job id.

## 7. Rủi ro, giới hạn và việc mở rộng

| Rủi ro | Giảm thiểu |
|---|---|
| Parse vẫn một pass, restart trước checkpoint đầu làm lại | Ghi rõ; checkpoint sau parse; nếu cần parse resume, mở task reader-offset riêng có test |
| Checkpoint quá nhiều object nhỏ | Gom batch, unique index, retention; đo overhead; chỉ checkpoint stage lớn |
| Mongo phình do checkpoint record | Chỉ record nhỏ; payload ở MinIO; giới hạn số batch/retention; index TTL/obsolete |
| Hai worker resume cùng job | Lease/attempt fencing, atomic update, unique checkpoint; test race |
| Progress event flood | Throttle 2s/2%, terminal luôn gửi; FE dedupe; không tăng revision mỗi batch |
| Artifact dở bị publish như đầy đủ | Chỉ publish sau required set + hash; view tiled phải đủ tile; report ghi omissions |
| Queue/job cũ generation | Checkpoint key gồm generation; sweep bỏ qua generation cũ; rebuild tăng generation |
| API restart làm job failed ngay | CloudStore giữ running/checkpoint; sweep resume; local Store ghi rõ không hỗ trợ |
| Timeout 900s | Stage budget + config; failed resumable; không tăng vô hạn |
| Không có cancel thật | Giữ limitation; không giả “đã hủy job” khi FE abort |

**Cleanup:** checkpoint/artifact orphan sau source delete/succeeded theo retention; không xóa source hoặc artifact đang được job khác dùng. Không đưa checkpoint vào `dist`/public assets; prefix private owner-scoped.

**Docs:** cập nhật converter README, `/v1/capabilities`, `contracts` sau khi runtime chạy; ghi env sweep/retention; không mô tả T08 là “đã có” trước khi test restart thật.

## 8. Thứ tự triển khai đề xuất

1. **Contract + observability trước**: thêm `progress` vào job/public_job/event, FE type/loading; chưa resume. Đo stage hiện tại.
2. **Progress từ subprocess**: `--progress-file`, `conversion.convert(progress=...)`, wire reader/`write_large`; FE thấy stage thật.
3. **Checkpoint sau parse/batch/tile**: Mongo `job_checkpoints`, MinIO payload, hash/validate; large tiled path trước.
4. **Resume flow**: load latest checkpoint, skip completed, test kill/restart; stale attempt fencing.
5. **Sweep 5 phút + startup**: atomic requeue, config, metrics, cleanup.
6. **Notification/loading polish + 9 locale**; docs/capabilities.
7. **Mở rộng** SVG/PDF/DXF hoặc parse offsets nếu có nhu cầu và bằng chứng; không gộp vào gate đầu.

Không bắt đầu bằng việc tăng timeout hoặc chạy lại toàn bộ file khi lỗi; ưu tiên quan sát/checkpoint trước.
