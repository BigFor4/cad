# Kết quả corpus DWG ngày 24/10/2026

Đã chạy reader trên cả 10 file được cung cấp. Cả 10 đọc được container và inventory, không có lỗi CRC hoặc exception giải mã được ghi nhận. Tất cả vẫn ở mức **partial**, chưa có đối chiếu AutoCAD. SHA256 sau kiểm tra khớp SHA256 lúc đọc; không ghi thay đổi vào DWG nguồn.

| File | Format | Objects | Đã decode | Một phần | Chưa hỗ trợ | Layer | Block | INSERT |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| PLAN - SITE.dwg | AC1024 | 34673 | 34475 | 0 | 198 | 4 | 17 | 17 |
| PLAN.dwg | AC1024 | 27006 | 26508 | 0 | 498 | 5 | 8 | 5 |
| TITLE.dwg | AC1024 | 1582 | 1092 | 0 | 490 | 6 | 3 | 0 |
| E1.dwg | AC1024 | 1478 | 932 | 0 | 546 | 26 | 54 | 48 |
| E2.dwg | AC1024 | 1112 | 576 | 0 | 536 | 17 | 9 | 116 |
| E3.dwg | AC1024 | 1666 | 1131 | 0 | 535 | 19 | 24 | 378 |
| E4.dwg | AC1024 | 2655 | 2061 | 0 | 594 | 68 | 30 | 545 |
| E5.dwg | AC1024 | 2824 | 2291 | 0 | 533 | 17 | 6 | 118 |
| ECS Symbols & Layers-init.dwg | AC1032 | 12788 | 11346 | 0 | 1442 | 78 | 175 | 1017 |
| LSX.223.21A.L1-BV_Vinmec_Smart_city_MSB.TD-BVSX.D-_combine-init.dwg | AC1021 | 981961 | 921634 | 1671 | 58656 | 151 | 6094 | 12327 |

Layer/block/INSERT là native records của host file, không cộng lại các dependency. Occurrence là hình/instance sau mở rộng nested block và XREF; các số này có ý nghĩa khác nhau. `decoded` xác nhận tiêu thụ stream của decoder, chưa chứng minh ngữ nghĩa tương đương AutoCAD.

E4 thiếu hai XREF `MECH/M2.dwg` và `HYDRO/H4.dwg` trong thư mục cung cấp. Báo cáo có bốn graph issues tương ứng bước tìm file và bước dựng graph; không thể tái tạo phần tham chiếu thiếu này từ host file.

File LSX lớn nhất có 981.961 object và 877.536 occurrence; lượt audit này mất khoảng 211.529 giây, không phải benchmark độc lập. Vẫn còn 1.671 object giải mã một phần và 58.656 object chưa hỗ trợ. Các occurrence còn thiếu gồm REGION, WIPEOUT, ARCALIGNEDTEXT, ACAD_TABLE và các biến thể LEADER/LWPOLYLINE/LINE/CIRCLE. Không dùng hình gần đúng để che những phần thiếu.

ECS có 32.289 occurrence; còn MULTILEADER chưa hỗ trợ ở native modelspace. SVG còn bỏ qua một số type đã có JSON như ellipse, spline, leader, dimension và hatch phức tạp; không đánh đồng coverage JSON với coverage SVG.

Đã chạy 16 unit tests thành công. Đã xem SVG ECS bằng trình duyệt để kiểm tra bố cục tổng thể; chưa dùng AutoCAD OPEN/AUDIT, so sánh ảnh độc lập hoặc kiểm tra DWG writer.

Chi tiết hash, object types, checksum counts, thời gian và graph issues: [báo cáo máy đọc được](../validation/2026-10-24-corpus.json). Cách chạy và giới hạn: [reader-0.1](../10-reader.md).

Ưu tiên tiếp theo theo plan: xử lý các biến thể native còn partial trong LSX; REGION/ACIS/WIPEOUT/MULTILEADER; bổ sung XREF bị thiếu; kiểm chứng tọa độ/rotation/scale/draw order/fonts với AutoCAD độc lập; sau đó mới nâng mức fidelity, mở HTTP API và triển khai writer theo các gate riêng.
