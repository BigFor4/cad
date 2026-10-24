# CAD Native Converter

Repo mới cho kế hoạch tự viết bộ đọc/ghi DWG và chuyển đổi SVG bằng C++/Python, chạy trên hạ tầng riêng.

**Trạng thái ngày 24/10/2026: thiết kế và kế hoạch, chưa có converter chạy được.** API và schema trong repo là hợp đồng dự thảo; chưa có endpoint nào được triển khai. Repo local đã được khởi tạo Git; chưa tạo remote GitHub.

## Ràng buộc từ yêu cầu

- Tự viết phần xử lý, không sao chép mã hoặc dùng thư viện/SDK CAD có sẵn; không ODA SDK, RealDWG, LibreDWG, ezdxf, trình chuyển đổi ngoài hoặc WASM CAD.
- Dùng C++ standard library cho core và Python standard library cho orchestration/API. Đây là cách hiểu làm việc về công cụ nền tảng được phép; không đưa framework bên thứ ba vào phương án chính.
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
