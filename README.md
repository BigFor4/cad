# CAD Native Converter

Repo tự viết bộ đọc DWG và xuất SVG bằng Python standard library, chạy hoàn toàn local.

Mới: [plan nhận file content hoặc URL để tải về rồi convert](docs/21-content-and-url-source-plan.md). Content upload đã có runtime; URL import đang ở mức thiết kế, có request/job/error contract và mục riêng trên docs UI.

Contract mới nhất: [formatForm → formatTo, nhận layer/mesh viewport và 42 hướng chuyển đổi](docs/19-viewport-input-and-format-pair-plan.md). Một request chỉ xuất một đích. **Đã có runtime giới hạn cho nguồn DWG/DXF/THREEJSVIEW → đích SVG/DXF/THREEJSVIEW**; enum đủ 7 key nhưng codec chưa có trả 422. [Checklist đang làm/bước tiếp theo](docs/IMPLEMENTATION_STATUS.md) · [Các mốc hoàn tất](docs/finish/README.md).

[Fidelity text/line/curve, THREEJSVIEW và snap](docs/17-fidelity-threejsview-and-api-plan.md) · [Test live browser theo layer](docs/18-live-fidelity-and-snap-test-plan.md). Docs UI có 10 operations tại `http://127.0.0.1:8099/docs`, runtime OpenAPI `/openapi.json`, proposal `/openapi-proposal.json`. [Cách gọi conversion API và bridge viewport](docs/20-conversion-runtime.md).

[Thiết kế PDF vector](docs/16-vector-pdf-and-universal-conversion-plan.md) giữ baseline 6 document formats/30 hướng trước khi bổ sung viewport input; dùng plan 19 cho contract mới nhất. Đã kiểm cấu trúc mẫu PDF local; PDF codec vẫn là kế hoạch.

Kế hoạch mở rộng mới: [DWG/DXF/DWF/DWFx/SVG và chuyển đổi hai chiều](docs/14-multiformat-conversion-plan.md), [audit lịch sử](docs/finish/15-expanded-corpus-assessment.md). Đã sửa FileDepList flag 2 và đọc inventory của 8 mẫu AC1021 trước đây bị từ chối; checksum vẫn được kiểm tra. Chưa có DWF/DWFx/PDF codecs hoặc SVG input.

**Trạng thái ngày 24/10/2026: reader và conversion subset chạy bằng Python stdlib.** ECS đã kiểm API, capture viewport, snap tĩnh, MTEXT Arial đậm xuống 3 dòng và vòng DXF bằng reader tự viết. Chưa xác minh tương đương AutoCAD; chưa có DWG writer. 39 operations OpenAPI/canonical schema cũ vẫn là dự thảo. Repo Git local chưa có remote GitHub.

## Chạy service cho BE

```sh
sh run.sh
```

Windows PowerShell: `py -m cad_native.server`. Mặc định `http://127.0.0.1:8099`; `GET /v1/capabilities`, `POST /v1/drawings?svg=true` nhận raw DWG bytes, `GET /v1/jobs/{id}` và tải artifacts khi xong. Cấu hình `CAD_HOST`, `CAD_PORT`, `CAD_DATA_DIR`, `CAD_API_TOKEN`; token bắt buộc nếu bind ngoài loopback.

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

Chi tiết [reader và giới hạn](docs/10-reader.md), [kết quả từng file thật](docs/finish/11-corpus-results.md). Trạng thái `partial` có nghĩa còn dữ liệu chưa hỗ trợ; exit code 0 không phải chứng nhận đủ thông tin như AutoCAD.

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

## Kiểm tra tài liệu và hợp đồng

```powershell
py tools/validate_contracts.py
```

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
