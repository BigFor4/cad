# Kiểm chứng text, layer, header và export — 25/10/2026

URL: `http://localhost:5173/viewer/b38c2a3bd99845948015a6f7ea83b6dd`, ECS Symbols & Layers-init.dwg, version active V1. Đã rebuild job `9bffbdb40e78449fbe354a9e3b752dd5` trên cùng key; nguồn giữ nguyên. Browser kiểm thử riêng, credential chỉ trong bộ nhớ; không lưu trace đăng nhập.

## Bằng chứng trực tiếp

- Click thật e4F01 (“HIGH VOLTAGE…”): selection chứa đúng entity, overlay là LineSegments viền alpha glyph, không có viền plane. [Ảnh chọn chữ](images/2026-10-25-text-outline.png).
- Gói CADVIEW tải đúng hai Arial faces regular/bold, FontFace status loaded và SHA-256 khớp; metric width e639B 10476.81 thay 10900.64 của fallback. [Security](images/2026-10-25-security-arial.png) xuống dòng LONG RANGE / [W] WIDE ANGLE như ảnh cung cấp; [SMALL REV](images/2026-10-25-small-rev-arial.png) ba dòng, bold sans-serif. Chưa chứng nhận font/semantic fidelity đầy đủ.
- Native TEXT center: baseline -125 cho height 250 và verticalAlign 2; MTEXT spacing factor .888 cho line height 370.
- [Cây layer](images/2026-10-25-layer-tree.png): 78 layer theo ID; expand entities, INSERT lồng theo instancePath; không dùng màu làm khóa. Màu không tạo group. Pagination 100 nodes; selection đếm logical entities trong mỗi layer.
- Header gộp document/options cạnh logo; [màn hình 500px](images/2026-10-25-header-500.png). Desktop đã kiểm ở 1440/1600 và 1024.
- [SVG xuất từ viewport thật](images/2026-10-25-svg-export.png): viewBox `-389.9526061046636 -148023.83624531378 271853 148165.53125`; không còn cụm text outlier phía trên do áp alignmentPoint hai lần.
- [PDF độc lập bằng PyMuPDF](images/2026-10-25-pdf-export.png): trang 1190 × 666.77 pt, lề 20 pt; trích được SMALL REV và STANDARD LAYERS; nội dung không có exponent numeric tokens. Font gốc và nội dung văn bản vẫn được nhúng. Khoảng trống bên trong khung nguồn vẫn là nội dung bản vẽ.
- API docs: 21 operations ở account mode; đổi đủ vi/en/fr/de/hi/en-AU/ko/ja/zh, tiêu đề và nhãn cập nhật; [ảnh tiếng Trung](images/2026-10-25-api-docs-zh.png).
- Đã quan sát viewer mở lại cùng file sau khi Vite tạo editor mới; ref mở route được gắn với phiên editor, tránh trạng thái trắng khi dev refresh.

## Kiểm thử

- Python: **60 tests pass**, với MongoDB/MinIO/Mailpit thật trong DB/bucket riêng.
- Frontend: build + lint pass; **9 unit tests pass**.
- Playwright: **2 pass** (version/active/default/explicit/rebuild/download/delete lifecycle và rebase snapshot trên text fixture trích từ ECS thật).
- [Corpus cuối](2026-10-25-final-corpus-api.json): **27/31 succeeded-partial**, nguồn không đổi. DWF unsupported, Vinmec OUTPUT_PROFILE_LIMIT, aerial và sun/sky NO_RENDERABLE_GEOMETRY. File conference room/condominium vẫn có unsupported 3D dù job trả thành công subset.

## Còn thiếu

Native DWG writer, các thế hệ DWG chưa có decoder, 3D/ACIS, SHX/advanced shaping, toàn bộ clipping/plot/lineweight và native group/filter semantics chưa đầy đủ. MTEXT background mask (e639B flags 3) chưa được phục hồi đầy đủ; vì vậy một số nét khung vẫn đi qua vùng chữ. Marker/circle và MULTILEADER native phải đối chiếu tiếp theo plan 22. Không dùng những ảnh này để tuyên bố mọi layer đã tương đương AutoCAD. [Plan 24](../24-text-export-layers-and-dwg-coverage.md) giữ các gate này mở.
