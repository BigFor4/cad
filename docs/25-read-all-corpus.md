# Đọc các file còn lỗi trong E1 - Standard

Ngày 25/10/2026. Phạm vi là bộ 31 file hiện có, không đồng nghĩa với mọi đời DWG hay mọi custom entity.

## Thay đổi

- DWF6: đọc trực tiếp ZIP descriptor và W2D 2D plot; giữ trang/layer, relative coordinates, đường/ellipse/fill và text subset. Chuẩn hóa đường dẫn gói trên Windows/Linux. Không dùng thumbnail làm geometry.
- ACIS: đọc native typed SAB v2 và topology vertex/point/edge; hiển thị cạnh thẳng/ellipse, thêm đường biểu diễn mặt cầu. Không thay solid bằng bounding box hoặc tuyên bố BRep đầy đủ.
- DWG lớn: giữ inventory gốc, stream occurrences thay vì giữ toàn bộ cây mở rộng trong RAM; tạo vector overview và CADVIEW detail tiles. Mỗi tile giữ handle, layer và instancePath của entity đọc được.
- CADVIEWZ: gzip có chiều dài mở rộng khai báo; giới hạn 128 MiB nén, 512 MiB giải nén và 96 MiB manifest. FE kiểm tra giới hạn trước/trong khi giải nén.
- Worker lưu overview, report, metrics và tile vào MinIO; DB chỉ giữ key/trạng thái. Rebuild dùng lại prefix/tên tile, không thêm version nguồn.
- FE zoom/pan nạp tối đa 4 tile cần xem; chế độ bản vẽ lớn khóa chỉnh sửa và xuất viewport chưa tải đầy đủ. Tải nguồn gốc vẫn giữ nguyên bytes.

## Giới hạn còn mở

- Đọc được/hiển thị được một file không chứng minh tất cả entity chính xác. Báo cáo tiếp tục `complete=false`, `autocadComparisonVerified=false` và liệt kê kiểu bị bỏ sót.
- Vinmec có nhiều native HATCH/SPLINE/REGION và các kiểu khác chưa giải mã; overview chỉ gồm hình học đọc được. Text nạp ở tile chi tiết; nét phức tạp ở overview có thể đơn giản hóa. XREF ngoài cần tài nguyên riêng.
- DWF indexed palette còn xấp xỉ, chưa đầy đủ clipping/markup/font traits và tọa độ trang chuẩn hóa. DWFx và 3D DWF chưa triển khai.
- ACIS chỉ wireframe/analytic isocurves; chưa bề mặt tô kín, spline BRep, transform body tùy ý hay chỉnh sửa solid.
- Header thực sự đọc subset: AC1021, AC1024, AC1032. Các đời khác vẫn cần decoder riêng; không bật bằng cách đổi whitelist.
- Chưa có writer DWG sau chỉnh sửa. Tải DWG nguồn không phải xuất bản đã chỉnh sửa.

## Chạy lại

```powershell
docker compose up -d --build --wait
python tools/test_corpus_account_api.py --targets THREEJSVIEW --cleanup --output out/corpus-read-all-api.json
python -m unittest discover -s tests
```

Lệnh corpus tạo tài khoản QA tạm, upload/verify/convert/poll/download report qua API thật, kiểm SHA-256 nguồn trước/sau; `--cleanup` xóa file QA. Không lưu mật khẩu/token vào báo cáo. Cần Python trên host cho CLI test; runtime Docker không cần Python host.

[Kiểm chứng API/browser và mốc hoàn tất](finish/2026-10-25-corpus-display-readers.md): 31/31 file có bản xem subset. Các gate full-fidelity/legacy/DWG writer ở plan 24 vẫn mở.

## Đặc tả tham khảo

- [ODA DWG format specification](https://www.opendesign.com/files/guestdownloads/OpenDesign_Specification_for_.dwg_files.pdf), ACIS entity data.
- [Spatial SAT format, bản 7](https://paulbourke.net/dataformats/sat/sat.pdf), typed binary identifiers, references và topology.
- Autodesk DWF/WHIP public opcode definitions: chỉ tham khảo mã opcode; reader được viết mới trong `cad_native/dwf_input.py`, không gọi SDK/converter ngoài.
