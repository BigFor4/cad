# CAD Native View

The UI now uses account/storage mode in `cad-native-converter` directly. Configure
MongoDB, MinIO and SMTP using the converter's `docs/cloud-storage.md`, then run
`python -m cad_native.server --env-file .env` in that repository and `npm run dev`
here. Open `http://127.0.0.1:5173/login` to register/sign in. `/files` lists your
uploads; `/viewer/{id}` reopens a stored drawing. Open Drawing and Ctrl+O show the
converted-file picker, with a separate upload action. Originals, large metadata
and converted artifacts live on MinIO, downloaded using short-lived signed URLs.
All account/library pages share the viewer's nine languages and saved locale.
The older local-only upload description below is superseded by this account flow.

The library has three-dot actions and a version manager. Unqualified viewer links
open the active version; `?version={versionId}` opens an explicit version. Rebuild
file rebuilds only the active version; each version also has its own rebuild
action. Rebuild reuses its existing job and MinIO artifact keys. Uploading a new
version preserves its original bytes separately. Download offers the original
format and supported SVG/DXF/PDF/CADVIEW exports; deletion uses a confirmation
modal. DWF/DWFx currently support original file storage/download only. Conversions
retain the converter's documented geometry/fidelity/resource limits.

Ứng dụng React + Vite + Jotai + TypeScript + SCSS, dùng trực tiếp `cad-native-converter` local. ESLint và Prettier đã được cấu hình. Không cần backend Esti-Mate, tài khoản OpenCloud, ODA SDK hoặc API cloud.

## Chạy local

Xem [hướng dẫn chạy đầy đủ API + worker + MongoDB + MinIO](../cad-native-converter/README.md#khởi-chạy-đầy-đủ-trên-windows). Cấu hình `.env` converter trước khi chạy Compose.


Cần Node.js **22.12+** và Python **3.10+**. Máy hiện tại có Node mới tại `D:\nvm\v22.22.2`; Node mặc định trong PATH có thể vẫn là v16. Mở PowerShell mới và chọn Node trước khi chạy npm:

```powershell
$env:PATH = 'D:\nvm\v22.22.2;' + $env:PATH
node --version
```

Terminal 1, khởi chạy converter:

```powershell
cd F:\dwg-react\cad-native-converter
docker compose up -d --build --wait
```

Terminal 2, khởi chạy frontend:

```powershell
cd F:\dwg-react\cad-native-view
npm ci
npm run dev
```

Mở **http://127.0.0.1:5173**. Chọn hoặc kéo thả `.dwg`, `.dxf`, `.cadview`, hoặc JSON snapshot đúng schema THREEJSVIEW. Giới hạn upload của converter hiện tại là 128 MiB. Không dùng JSON Three.js bất kỳ thay cho CADVIEW snapshot.

`.env.example` mô tả cấu hình. Có thể copy thành `.env.local` để thay `CAD_CONVERTER_TARGET` hoặc thêm `CAD_CONVERTER_TOKEN` nếu converter yêu cầu token. Token được proxy gửi từ phía Vite; không đưa token vào biến `VITE_*`.

## Luồng dữ liệu

```text
React/Jotai → /cad-api (Vite proxy) → cad-native-converter :8099
  raw file upload → preflight → conversion → WebSocket job.updated + HTTP snapshot → CADVIEW + report
CADVIEW → public/cad-native/threejsview.mjs → public/Three → viewport
viewport snapshot → upload THREEJSVIEW → conversion → SVG / DXF / CADVIEW
```

- `src/lib/jobEvents.ts`: một WebSocket theo tài khoản mỗi tab, reconnect có backoff; đọc HTTP snapshot khi ready để khôi phục sự kiện bỏ lỡ.
- `src/lib/cadNativeClient.ts`: client trực tiếp cho `/v1/documents`, `/v1/conversions/preflight`, `/v1/conversions`, `/v1/jobs` và artifacts. Dùng đúng key `formatForm` của converter.
- `src/lib/threeEditor.ts`: vòng đời Editor/Viewport, renderer, signal subscriptions, layer visibility, selection, commands, undo/redo và export snapshot. Scene/buffer Three.js nằm ngoài Jotai; atoms chỉ giữ trạng thái UI và metadata.
- `src/state/workspace.ts`: document, layers/selection, settings, progress, error và command history.
- `public/Three`: runtime được bạn copy sẵn từ frontend Vue, giữ nguyên. React mount/unmount DOM Editor theo cách tích hợp của `three-react-editor`, với adapter riêng cho CADVIEW.
- `public/cad-native/threejsview.mjs`: bridge từ `cad-native-converter/integration/threejsview.mjs`. CADVIEW1 không tương thích ngầm với native-scene-v3 của ứng dụng cũ.
- `scripts/build-three-vendor.mjs`: bundle TipTap/ProseMirror thành ESM local dùng chung chunks cho editor chữ trong Three. Tự chạy trước `dev`, `build`, `preview`; không tải thư viện từ CDN.
- `scripts/entries/signals.mjs`: chuyển signals UMD cũ sang ESM qua import map, không sửa `public/Three`. `public/cad-native/runtime-loader.js` nạp module Three bằng browser native import để giữ đúng runtime giữa Vite dev và production.
- `public/cad-fonts`: font cùng license từ frontend hiện có, phục vụ text tools và font UI local.

Bridge chuyển WCS `(X,Y,Z)` sang hệ viewport `(-X,Z,Y)` và áp dụng biến đổi ngược khi export. Metadata analytic/handle nguồn được giữ khi geometry tương ứng chưa thay đổi. Các primitive thuộc cùng entity được xử lý để tránh xuất lặp analytic geometry.

## Sử dụng

- Tìm, chọn, zoom tới layer; bật/tắt từng layer hoặc tất cả; giữ cả layer trống.
- Nút Layer và Properties trên toolbar bật/tắt độc lập hai bảng; nút đóng trong từng bảng cũng ẩn bảng đó.
- Chọn đối tượng để xem metadata và chỉnh các thuộc tính viewport hỗ trợ: layer, màu, tọa độ, cao độ, góc xoay, độ mờ; đối tượng chữ còn hỗ trợ nội dung, chiều cao, font và kiểu chữ. Có thể chỉnh giá trị chung cho nhiều đối tượng, zoom hoặc ẩn/hiện selection.
- Với geometry nguồn LINE, CIRCLE và LWPOLYLINE/2D POLYLINE có descriptor phù hợp, Properties cung cấp các thao tác hình học được hỗ trợ kèm preview/apply/cancel. Đây là chỉnh sửa subset trên geometry editor, không phải ODA native database editor.
- Chuột phải trong viewport mở menu thao tác bản vẽ; Shift + chuột phải mở menu bắt điểm một lần. Các chế độ bắt điểm cũng có thể bật/tắt trong Drawing settings.
- Chọn ngôn ngữ ở thanh trên: English, Tiếng Việt, Français, Deutsch, हिन्दी (Ấn Độ), English (Australia), 한국어, 日本語 hoặc 中文. Dictionary được tổ chức theo locale trong `src/i18n/`; English (Australia) kế thừa English và ghi đè các khác biệt chính tả. Lựa chọn được lưu trong trình duyệt.
- Cuộn để zoom, giữ chuột giữa để pan; nút Zoom extents đưa toàn bản vẽ vào khung.
- Toolbar và command input gọi command registry của Three: `LINE`, `PLINE`, `RECTANG`, `CIRCLE`, `ARC`, `TEXT`, `MOVE`, `COPY`, `ROTATE`, `ERASE`, `ZOOM`/`FIT`. Command input có gợi ý, điều hướng bàn phím và bật/tắt lịch sử.
- Nhập tọa độ tuyệt đối với `#x,y`; ví dụ `LINE` → `#120,20` → `#140,40` → Enter trống để kết thúc. Esc hủy lệnh. Mũi tên lên/xuống gọi lịch sử lệnh. Thao tác hỗ trợ phụ thuộc command hiện có trong Three.
- GRID / ORTHO / OSNAP điều khiển viewport; F3/F8/F10/F11/F12 điều khiển các chế độ drafting tương ứng. Undo/redo dùng history của Editor.
- “Xuất bản vẽ” lấy snapshot hình học hiện tại, bao gồm chỉnh sửa và layer visibility, rồi convert và tải file. Tải báo cáo JSON riêng trong cùng hộp thoại.
- Source upload được giữ bất biến ở converter. Chỉnh sửa trong trình duyệt chưa tự lưu; xuất snapshot để lưu kết quả. Reload làm mất phiên chỉnh sửa.
- “Dừng chờ” hủy request và subscription chờ job của frontend. Converter hiện chưa có endpoint hủy job đã nhận.

## Phạm vi converter

Theo runtime hiện có trong repo converter:

| Nguồn                                      | Đích có thể xuất      |
| ------------------------------------------ | --------------------- |
| DWG (reader một phần AC1021/AC1024/AC1032) | SVG, DXF, THREEJSVIEW |
| ASCII DXF subset                           | SVG, DXF, THREEJSVIEW |
| THREEJSVIEW packet/snapshot                | SVG, DXF, THREEJSVIEW |

**Chưa có DWG writer**, reader SVG/PDF/DWF hoặc writer PDF/DWF. UI không hiển thị các lựa chọn đó như chức năng đã hỗ trợ. Mọi báo cáo converter hiện ghi `complete=false`, chưa được xác minh tương đương AutoCAD. DXF export là geometry subset và có thể flatten block; snapshot hình học không bảo toàn mọi object/style/properties của DWG. Chi tiết xem `cad-native-converter/docs/20-conversion-runtime.md`.

Layers, selection và các thao tác chỉnh sửa viewport được chuyển sang React trong giới hạn API/geometry hiện có. Đây không phải port đầy đủ ODA Editor: sửa native DWG database/text properties, grip editing ODA, database replay và các chức năng Open Cloud/versioning chưa được hỗ trợ. Không giả lập việc ghi DWG/version khi converter chưa có DWG writer; thay vào đó, chỉnh sửa được xuất qua snapshot geometry subset.

## Kiểm tra và build

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
npm run build
npm run preview
```

E2E cần converter chạy tại cổng 8099. Cấu hình dùng Chrome hệ thống trên Windows (hoặc `PLAYWRIGHT_CHROME_PATH`); có thể cài Chromium bằng `npx playwright install chromium` và chỉnh `playwright.config.ts` cho máy khác. Tests dùng DXF fixture nhỏ, kiểm tra layer trống, vẽ/undo/redo, tọa độ WCS của snapshot export, SVG/report downloads và phục hồi sau input lỗi. Screenshots ở `test-results/`, không đưa bản vẽ người dùng vào Git.

`npm run build` sinh `dist/` gồm runtime Three, vendor modules và fonts. `npm run preview` dùng cổng **4173** và cùng proxy converter. Khi deploy `dist/` bằng web server khác, cần cấu hình reverse proxy `/cad-api/*` → converter (bỏ prefix `/cad-api`); server static thuần không tự chạy converter. Import map và asset paths hiện được cấu hình cho hosting ở root `/`.

TipTap được khóa ở **2.27.3**, có [bản vá chính thức cho nhánh v2](https://github.com/ueberdosis/tiptap/pull/8301) và giữ API tương thích runtime Three. Advisory metadata hiện có thể vẫn gắn cờ v2 đã vá ([upstream issue](https://github.com/ueberdosis/tiptap/issues/8339)); implementation `mergeAttributes` của package đã được kiểm tra với JSON chứa own `__proto__`, không tạo inherited DOM attributes.
