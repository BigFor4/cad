# CAD Native Converter

Ưu tiên tiếp tục: **[kế hoạch 2026-10-27 — yêu cầu mới và toàn bộ backlog chưa hoàn tất](../docs/2026-10-27/README.md)**. Đợt thực thi plan 27/10 có WebSocket theo tài khoản và các sửa chữa hiển thị subset; xem [báo cáo và giới hạn](../docs/2026-10-27/finish/implementation.md).
[Mục lục docs](docs/README.md) · [Audit đã làm/chưa làm 25/10](docs/validation/2026-10-25-plan-audit.md).

Mới nhất: [31/31 file E1 - Standard có bản xem qua API Docker](docs/finish/2026-10-25-corpus-display-readers.md). DWF 2D, ACIS wireframe và bản vẽ DWG lớn đã có nhánh đọc subset; chưa phải toàn bộ CAD fidelity hoặc mọi đời DWG.

Account/storage mode now runs in this same Python service: MongoDB stores account,
session and small file/job records; private MinIO stores immutable originals,
conversion metadata and artifacts. See [setup and API contract](docs/cloud-storage.md).
Configure `.env` from `.env.example`, then run
`docker compose up -d --build --wait` to build and run
the converter API, conversion job worker, MongoDB, MinIO and email service together.
For host Python development instead, install `python -m pip install -r requirements.txt`, then run storage services with
`docker compose up -d mongo minio mailpit`, then
`python -m cad_native.server --env-file .env`. The disk-only instructions below
require `--local-storage`; the reader CLI remains independent of cloud storage.

Repo tự viết bộ đọc DWG và xuất SVG bằng Python standard library, chạy hoàn toàn local.

Mới: [plan nhận file content hoặc URL để tải về rồi convert](docs/21-content-and-url-source-plan.md). Content upload đã có runtime; URL import đang ở mức thiết kế, có request/job/error contract và mục riêng trên docs UI.

Contract mới nhất: [formatForm → formatTo, nhận layer/mesh viewport và 42 hướng chuyển đổi](docs/19-viewport-input-and-format-pair-plan.md). Một request chỉ xuất một đích. **Đã có runtime giới hạn cho nguồn DWG/DXF/THREEJSVIEW → đích SVG/DXF/THREEJSVIEW**; enum đủ 7 key nhưng codec chưa có trả 422. [Checklist đang làm/bước tiếp theo](docs/IMPLEMENTATION_STATUS.md) · [Các mốc hoàn tất](docs/finish/README.md).

[Fidelity text/line/curve, THREEJSVIEW và snap](docs/17-fidelity-threejsview-and-api-plan.md) · [Test live browser theo layer](docs/18-live-fidelity-and-snap-test-plan.md). Docs UI có 10 operations tại `http://127.0.0.1:8099/docs`, runtime OpenAPI `/openapi.json`, proposal `/openapi-proposal.json`. [Cách gọi conversion API và bridge viewport](docs/20-conversion-runtime.md).

[Thiết kế PDF vector](docs/16-vector-pdf-and-universal-conversion-plan.md) giữ baseline 6 document formats/30 hướng trước khi bổ sung viewport input; dùng plan 19 cho contract mới nhất. Đã kiểm cấu trúc mẫu PDF local; PDF vector subset đã có; xem phạm vi hiện tại trong plan 24.

Kế hoạch mở rộng mới: [DWG/DXF/DWF/DWFx/SVG và chuyển đổi hai chiều](docs/14-multiformat-conversion-plan.md), [audit lịch sử](docs/finish/15-expanded-corpus-assessment.md). DWF6/W2D đã có reader 2D plot subset; DWFx chưa có decoder. SVG/PDF input có subset có giới hạn. Hai mẫu DWG 3D có nhánh đọc SAB để hiển thị cạnh và đường biểu diễn mặt cầu, chưa tessellate BRep. [Phạm vi đọc bộ file hiện tại](docs/25-read-all-corpus.md).

**Trạng thái ngày 01/11/2026: reader và conversion subset chạy bằng Python stdlib.** Đã có writer `THREEJSVIEW → DWG` AC1032 từ snapshot đã sửa, profile `ac1032-edited-scene-geometry-v1`; FE có lựa chọn DWG và tải `output.dwg`. Mẫu ECS 59.343 record đã mở được trong Autodesk TrueView/Core 2027 trong QA độc lập. Chưa xác minh AUDIT hoặc tương đương toàn bộ dữ liệu CAD; block được mở rộng, không giữ layout/custom object gốc. `strict-native` vẫn bị chặn. Đường copy nguồn `DWG → DWG` giữ riêng profile `native-dwg-source-copy-v1`. [Phạm vi và bằng chứng DWG export](docs/dwg-export-research.md).

## Khởi chạy đầy đủ trên Windows

Yêu cầu Docker Desktop (Linux containers), Node.js 22.12+ và npm. Không cần cài Python ở máy host khi dùng Docker.

Terminal 1:

```powershell
cd F:\dwg-react\cad-native-converter
Copy-Item .env.example .env # chỉ lần đầu; cấu hình secret, origin và endpoint trong .env
# Giữ .env hiện có nếu đã cấu hình.
docker compose up -d --build --wait
docker compose ps
docker compose logs --tail 100 converter
```

Để dùng đúng Arial của bản vẽ trên máy Windows này (tránh thay font khi convert), chuẩn bị font một lần:

```powershell
New-Item -ItemType Directory -Force .local/fonts
foreach ($font in @('arial.ttf','arialbd.ttf','ariali.ttf','arialbi.ttf')) {
    Copy-Item -LiteralPath (Join-Path $env:WINDIR "Fonts/$font") -Destination .local/fonts/
}
docker compose up -d --build --wait converter
```

Compose mount thư mục font ở chế độ chỉ đọc; font không vào Git hoặc image. Có thể đổi `CAD_FONTS_HOST_PATH` sang thư mục font được phép sử dụng của deployment. Nếu không có font gốc, báo cáo ghi `FONT_SUBSTITUTED` và dùng fallback; không đảm bảo cùng độ rộng. CADVIEW nhúng font được phép embed, kiểm hash khi FE tải, để canvas dùng cùng face với metrics và SVG/PDF. Muốn đổi font đang cache hãy restart converter và rebuild version.

WebSocket `GET /v1/events` chạy trong chính service Python, xác thực bằng session cookie và kiểm tra `Origin`. Vite proxy `/cad-api` đã bật `ws: true`. Production reverse proxy cần chuyển tiếp HTTP/1.1 `Upgrade`/`Connection`, giữ cookie, `Origin` và timeout lớn hơn heartbeat 15 giây. Cấu hình `CAD_ALLOWED_ORIGINS` đúng origin FE; dùng HTTPS/WSS khi triển khai HTTPS. Không truyền userId hoặc token trên URL.

FE dùng một socket chung mỗi tab, nhận `job.updated` và `library.updated`. Sau `ready`/reconnect FE đọc HTTP snapshot một lần, sau đó cập nhật theo sự kiện; không poll 500 ms. `generation`/`revision` phân biệt các lần rebuild cùng job ID. Socket hiện dành cho **một API instance**; chưa có broker liên tiến trình hoặc event log bền vững. Multi-tab dùng nhiều kết nối, tối đa 8 kết nối/tài khoản; logout/thu hồi session đóng socket trong khoảng 3 giây.

Image `converter` chứa cả API và conversion worker; worker được service khởi tạo, không có service Node.js `cad-api` riêng. MongoDB lưu record nhỏ; MinIO giữ nguồn, metadata và artifact. Không commit `.env`.

Terminal 2:

```powershell
cd F:\dwg-react\cad-native-view
npm ci
npm run dev -- --host localhost
```

Mở `http://localhost:5173/login`; đăng ký tài khoản, xác minh email qua Mailpit `http://localhost:8025` khi được yêu cầu. API docs: `http://localhost:8099/docs`; MinIO console: `http://localhost:9001`. Dùng cùng hostname với `CAD_ALLOWED_ORIGINS` và `CAD_APP_URL`; đừng đổi qua lại localhost/127.0.0.1 trong một phiên đăng nhập. `.env.local` FE có `CAD_CONVERTER_TARGET=http://127.0.0.1:8099` nếu cần đổi proxy.

Sau khi sửa converter/worker: chạy lại `docker compose up -d --build --wait`; sau đó **Rebuild file** cho version active để cập nhật artifact trên cùng key MinIO. Viewer sạch tự tải lại sau sự kiện hoàn tất; nếu có chỉnh sửa chưa xuất, viewer báo có bản rebuild mới và giữ phiên chỉnh sửa. Không cần xóa file hay upload lại.

Nếu đăng nhập trả 500: kiểm tra `/readyz`, `docker compose ps` và log converter; xác nhận MongoDB/MinIO healthy và `.env` đúng. Nếu presigned URL không tải được: kiểm tra `CAD_MINIO_PUBLIC_ENDPOINT` là địa chỉ trình duyệt truy cập được cùng CORS/origin. Không dùng hostname Docker nội bộ `minio` làm public endpoint.

Nếu Compose báo `mongo is unhealthy`, xem `docker compose logs --tail 50 mongo`.
Image `mongo:8.0` hiện có thể lấy bản 8.0.34, từ chối khởi động trên Ubuntu
`7.0.0-38-generic` dù `/proc/version_signature` ghi upstream `7.0.14`
([MongoDB SERVER-136848](https://jira.mongodb.org/browse/SERVER-136848)).
Compose mặc định ghim `mongo:8.2.7`, đã kiểm tra trên kernel này; có thể đổi bằng
`CAD_MONGO_IMAGE` trong `.env`. Sau khi đổi, chạy:

```sh
docker compose pull mongo
docker compose up -d --build --wait
```

Giữ volume `mongo-data`; không dùng `docker compose down -v` để chữa healthcheck.
Với database 8.0 đã có dữ liệu, kiểm tra FCV là `8.0` và làm theo
[quy trình nâng cấp MongoDB 8.2](https://www.mongodb.com/docs/manual/release-notes/8.2-upgrade-standalone/)
trước khi đổi image; không tự hạ về 7.0 hoặc tăng FCV để bỏ qua lỗi.
Kernel thực sự nằm trong khoảng 6.19–7.0.13 vẫn cần được cập nhật theo
[hướng dẫn tương thích của MongoDB](https://jira.mongodb.org/browse/SERVER-125742).

Các chế độ host Python/local-storage bên dưới dành cho phát triển riêng, không thay thế cấu hình account đầy đủ. [Hướng dẫn storage](docs/cloud-storage.md) · [Phạm vi DWG và công việc fidelity](docs/24-text-export-layers-and-dwg-coverage.md).

## Chạy service cho BE

```sh
python -m cad_native.server --local-storage
```

Windows PowerShell: `py -m cad_native.server --local-storage`. Mặc định `http://127.0.0.1:8099`; `GET /v1/capabilities`, `POST /v1/drawings?svg=true` nhận raw DWG bytes, `GET /v1/jobs/{id}` và tải artifacts khi xong. Cấu hình `CAD_HOST`, `CAD_PORT`, `CAD_DATA_DIR`, `CAD_API_TOKEN`; token bắt buộc nếu bind ngoài loopback.

[API và ví dụ BE Node.js/cURL](docs/13-running-service.md) · [Roadmap đủ 13 mã header](docs/12-version-roadmap.md). Các mã chưa có decoder trả 422; không đổi magic header hoặc tự dùng converter khác.

## Chạy reader

Yêu cầu Python 3.10 trở lên, không cần cài package CAD hoặc package Python bên ngoài.

```powershell
py -m cad_native read "E1 - Standard\ECS Symbols & Layers-init.dwg" --out out\ecs --svg
py -m cad_native read "E1 - Standard\E1 - Standard\E2.dwg" --resource-root "E1 - Standard" --out out\e2 --svg
py -m cad_native audit "E1 - Standard" --out out\audit-release
py -m unittest discover -s tests -v
```

Kết quả đọc gồm `drawing.json`, `layers.json`, `blocks.json`, `inserts.json`, `report.json`; tùy chọn `--svg` thêm `preview.svg`. `inserts.json` chứa vị trí, rotation, scale, ma trận local → world và vị trí world cho từng occurrence. XREF chỉ được nạp trong resource root local. File nguồn không bị ghi lại.

Chi tiết [reader và giới hạn](docs/finish/10-reader.md), [kết quả từng file thật](docs/finish/11-corpus-results.md). Trạng thái `partial` có nghĩa còn dữ liệu chưa hỗ trợ; exit code 0 không phải chứng nhận đủ thông tin như AutoCAD.

## Ràng buộc từ yêu cầu

- Tự viết phần xử lý, không sao chép mã hoặc dùng thư viện/SDK CAD có sẵn; không ODA SDK, RealDWG, LibreDWG, ezdxf, trình chuyển đổi ngoài hoặc WASM CAD.
- Reader hiện dùng Python standard library để nghiên cứu format và kiểm tra nhanh trên corpus thật. Chỉ cân nhắc chuyển phần nóng sang C++ sau profiling; không thêm engine CAD khác.
- Không gọi API cloud để đọc, convert, lấy properties hoặc xuất DWG/SVG. Dịch vụ mới mặc định lưu file local.
- Đọc bảng layer kể cả layer trống; phân biệt layer groups/filters, CAD GROUP, BLOCK/INSERT và XREF.
- Trả hình học, tọa độ gốc và biến đổi, thuộc tính, độ dài/diện tích có sai số và trạng thái rõ ràng.
- Có API cho import, truy vấn, đo, export SVG/DWG, kiểm tra, job, artifact và báo cáo mức độ bảo toàn.
- Nghiên cứu chiều SVG → DWG với dữ liệu CAD bổ sung; không cam kết phục hồi dữ liệu không tồn tại trong SVG.

## Đọc kế hoạch

1. [Kế hoạch công việc, nguồn lực, mốc và nghiệm thu](docs/01-plan.md)
2. [Kiến trúc và giới hạn phụ thuộc](docs/02-architecture.md)
3. [Tự viết engine DWG theo từng phiên bản](docs/03-dwg-engine.md)
4. [Mô hình dữ liệu layer/group/entity và phép đo](docs/04-data-model.md)
5. [SVG và xuất ngược sang DWG](docs/05-svg-roundtrip.md)
6. [Danh mục API và quy ước](docs/06-api.md)
7. [Tích hợp vào backend/frontend hiện tại](docs/07-migration.md)
8. [Bộ dữ liệu và kiểm chứng tương thích](docs/08-validation.md)
9. [Nguồn nghiên cứu, quyết định, phần chưa xác minh](docs/09-sources-decisions.md)

Hợp đồng máy đọc được: [OpenAPI 3.1](contracts/openapi.json), [schema canonical model](contracts/cad-model.schema.json), [schema fidelity report](contracts/fidelity-report.schema.json). Ví dụ trong `examples/` là dữ liệu tự tạo để minh họa thiết kế, không phải kết quả đã đọc từ DWG thật.

## Ước lượng sơ bộ

Phạm vi 2D có giới hạn cho AC1015 và AC1032: **121–199 tuần kỹ sư**, trước dự phòng. Nhóm khoảng 4 người: **12–18 tháng lịch** là khoảng lập kế hoạch ban đầu, cần điều chỉnh sau spike và corpus thật. Đây không phải thời hạn cho mọi DWG/3D/custom object. Các gate có thể yêu cầu kéo dài hoặc giảm ma trận hỗ trợ; không thay engine bên ngoài trái yêu cầu.

Mốc sớm: 2–3 tuần nghiên cứu có bằng chứng; 3–4 tháng cho ứng viên đọc AC1015 2D và SVG; 5–8 tháng cho vòng đọc/ghi AC1015 giới hạn. AC1032 có nhánh nghiên cứu song song nhưng chỉ phát hành sau khi kiểm chứng độc lập.


Lệnh chỉ kiểm tra cấu trúc JSON, liên kết hợp đồng, operation IDs và ví dụ. Không xác nhận DWG, khả năng chuyển đổi hay tính tương thích CAD.
Mã header	Phiên bản AutoCAD
AC1002	AutoCAD Release 2.5
AC1003	AutoCAD Release 2.6
AC1004	AutoCAD Release 9
AC1006	AutoCAD Release 10
AC1009	AutoCAD R11 / R12
AC1012	AutoCAD R13
AC1014	AutoCAD R14
AC1015	AutoCAD 2000, 2000i, 2002
AC1018	AutoCAD 2004, 2005, 2006
AC1021	AutoCAD 2007, 2008, 2009
AC1024	AutoCAD 2010, 2011, 2012
AC1027	AutoCAD 2013, 2014, 2015, 2016, 2017
AC1032	AutoCAD 2018 trở lên, gồm các phiên bản 2018–2026
