# Audit code trước khi sửa

Thời điểm đọc code: **2026-10-26 21:13 (giờ địa phương)**. Working tree sạch; lượt này chỉ đọc code/docs, **chưa mở trình duyệt, chưa chạy test, chưa tái hiện trên file thật**. Vì vậy các kết luận dưới đây phân biệt rõ:

- **Xác nhận trong code**: đường code tồn tại/không tồn tại, hoặc một giá trị bị ghi đè theo logic đọc được.
- **Giả thuyết cần tái hiện**: khớp với triệu chứng người dùng nhưng chưa có file/version/handle/ảnh chuẩn trong folder này.

Không dùng audit này để tuyên bố đã sửa lỗi. Ảnh và file người dùng gửi trong chat chưa được lưu thành fixture độc lập; bước chuẩn bị của từng task phải bổ sung.

## Bảng đối chiếu

| # | Yêu cầu | Bằng chứng code | Kết luận | Phần chưa xác minh | Task |
|---|---|---|---|---|---|
| 1 | Nút Resize cho text ở chuột phải | `Viewport.js:557-568` có `setTextBoundsEditMode`; `Viewport.js:2404-2426` có `startTextBoundsResize`; `ContextMenu.tsx:146-206` chỉ có Move/Rotate/Scale/Mirror/Erase; `threeEditor.ts` không expose `setTextBoundsEditMode` | **Xác nhận**: năng lực resize bbox đã có một phần nhưng không có đường UI để bật | Chưa rõ text nào người dùng chọn (TEXT/MTEXT/imported), và hành vi mong muốn với TEXT một dòng | T01 |
| 2 | Text vẽ mới đủ thuộc tính như text mặc định | `DrawingAuthoredTextProperties.mjs:16-38` có 15 property (contents, style, justify/attachment, text height, rotation, line spacing, width…); `threeEditor.ts:592-643` chỉ thêm 7 property text cơ bản; không có call site `authoredTextProperties`/`prepareAuthoredTextProperties` trong `src` | **Xác nhận**: builder property cho authored text tồn tại nhưng chưa được nối vào Inspector/snapshot | Chưa xác định “text mặc định” là file import hay text mẫu trong app; cần fixture cả hai | T02 |
| 3 | Chọn text bị tô cam | `Viewport.js:230-231` định nghĩa outline cam; `Viewport.js:5123-5124` bỏ qua bbox cho markup text; `Viewport.js:5188-5193` tạo `MeshBasicMaterial` phủ lên glyph với `map` gốc + `color: 0xff7a00`, opacity 0.9 | **Xác nhận nhánh code**: overlay selection đang tô kín glyph màu cam, không chỉ vẽ viền | Chưa tái hiện trên đúng file/ROI; cần ảnh trước/sau và kiểm tra text nhiều màu | T03 |
| 4 | Đổi justify làm gom size | `DrawingTextFrameRenderer.mjs:15` ép mọi run dùng `textSize: Number(data.nativeTextPropertyEdits?.textHeight) || r.textSize`; `Viewport.js:2311` ghi `data.nativeTextPropertyEdits.textHeight = data.textSize` trong `applyAuthoredTextProperty` cho mọi key | **Xác nhận cơ chế**: khi `textHeight` bị ghi, mọi run bị ép về cùng size; đổi justify đi qua nhánh này sẽ mất size riêng | Cần xác nhận UI hiện gọi `applyAuthoredTextProperty` hay `setSelectionProperty`; cần fixture nhiều run size/font khác nhau | T04 |
| 5 | Sửa Properties cập nhật view | `InspectorPanel.tsx:107-126` chỉ gọi `editor.setSelectionProperty`; `threeEditor.ts:1861-1955` xử lý 7 key text bằng `SetValueCommand` + dispatch `drawingAppearanceChanged`; không gọi `applyAuthoredTextProperty`/`applyNativeTextProperty` từ `src` | **Xác nhận**: thiếu route apply cho native text và cho phần lớn property authored; một số field chỉ đổi `userData`, không rebuild glyph/frame | Chưa rõ field nào người dùng thấy “không đổi”; cần kiểm từng field | T05 |
| 6 | Kéo rộng panel Properties/Layers | `app.scss:467-487` đặt `width: 236px`/`244px` cố định; `app.scss:1654-1667` biến panel thành overlay cố định trên mobile; không có drag handle/state width | **Xác nhận**: chưa có resize; cần thêm state + handle, không chỉ đổi CSS | Chưa chốt “modal Properties” là panel hay modal thật | T06 |
| 7 | Properties hiện chuỗi MTEXT thô | `decode.py:306` lưu `text=s.tu()` (raw MTEXT); `view.py:233` gửi nguyên `geometry`; `threeEditor.ts:594-599` fallback `String(object.userData.text ?? text?.text ?? '')`; `text_layout.py:114-161` có `rich_characters` bóc format nhưng `layout()` chỉ trả `lines`, không trả `displayText` | **Xác nhận**: không có trường text hiển thị riêng; UI có thể rơi về raw `{\f...;...}` | Cần xác nhận đúng entity/handle và mức format (một run hay nhiều run) | T07 |
| 8 | Convert file lớn có checkpoint/cron/progress | `cloud.py:543-608` chạy một subprocess `cad_native convert` trọn gói; `cloud.py:479-517` worker lease/attempt nhưng không có checkpoint; `cloud.py:454-459` event chỉ có status/generation/revision; `public_job` không trả progress; `server.py:79-85` chế độ local đánh failed job bị restart | **Xác nhận khoảng trống kiến trúc**: chưa có stage/checkpoint/progress/resume; chưa có cron 5 phút | Chưa đo stage nào chậm nhất trên file lớn; chưa xác định format đích cần resume trước | T08 |
| 9 | Dịch đầy đủ | `src/i18n/` có 9 locale; `index.test.ts` kiểm key parity; các key mới của Resize/progress/checkpoint chưa tồn tại | **Xác nhận**: cần thêm key vào cả 9 dictionary và test parity | Cần chốt thuật ngữ UI cho “resize/checkpoint/resume” trước khi dịch | T09 |

## Chi tiết từng nhánh code

### Resize text

`Viewport.js` đã có:

- `editor.textBoundsEditMode` và `editor.setTextBoundsEditMode(enabled)` (dòng 557-568).
- `editor.prepareTextBoundsResize()` (dòng 566-575) chuẩn bị proxy/renderer cho text import.
- `startTextBoundsResize()` (dòng 2404) dùng 8 grip, `resizeTextBoxBounds` và `SetDrawingTextCommand`.
- `syncTextWidthGrip()` (dòng 3288-3360) hiển thị frame/grip và chỉ cho text hợp lệ.
- `setTextBoundsEditMode` không được khai báo trong `ThreeEditorHandle` (`src/types/editor.ts:113-144`), không có action `RESIZE` trong `threeEditor.ts`, và `ContextMenu` không có mục tương ứng.

Kết luận: không cần viết lại thuật toán resize; cần nối UI/state và xử lý vòng đời chọn đối tượng. Phải kiểm tra riêng trường hợp native TEXT một dòng vì `prepareTextBoundsResize` có thể dựng proxy MTEXT.

### Property authored so với property import

`authoredTextProperties()` trả các row dạng:

```js
{ label, nativeKey, value, nativeValue, editor, options, editable, readOnly, supported, reason }
```

`EditorProperty` hiện chỉ có `key/label/value/editable/kind` (`src/types/editor.ts:64-72`), nên Inspector không có `options`, `supported`, `reason` hay `nativeKey`. `InspectorPanel` đang đặc cách `textAlign`, `fontWeight`, `fontStyle`, `color`; không có renderer tổng quát cho row native.

Kết luận: T02 cần mở rộng contract property trước khi thêm row; nếu chỉ thêm row vào mảng hiện tại, select 9 attachment và các field read-only sẽ không render đúng.

### Selection highlight

Hai đường highlight đang tồn tại:

- `selectionLineMaterial` màu `0xff7a00` cho wireframe/đường viền.
- Với `markupTextOutline`, code tạo một mesh mới dùng `source.material.map` và color cam, opacity 0.9; đây là **tô lại glyph**, không phải viền.

`isMarkupText` bỏ qua `Box3Helper`, nên text không có bbox thay thế; overlay glyph là thứ người dùng thấy. T03 phải bỏ mesh fill này và dùng outline/boundary hoặc frame, đồng thời giữ fallback rẻ cho text lớn.

### Justify và run style

`applyAuthoredTextProperty` (dòng 2289-2322) xử lý `attachment`, `textHeight`, `width`, line spacing. Với mọi key, dòng 2311 ghi `nativeTextPropertyEdits.textHeight = data.textSize`. Sau đó `DrawingTextFrameRenderer.documentFor()` (dòng 8-15) áp `textHeight` cho **mọi run**. Vì vậy một thao tác justify/attachment có thể ghi đè size từng run.

Đây là giả thuyết mạnh, không phải kết luận đã tái hiện: cần biết UI đang gọi `applyAuthoredTextProperty` (có vẻ chỉ dùng cho text auth) hay `setSelectionProperty` (đường hiện tại của Inspector). Nếu Inspector gọi đường thứ hai, `drawingAppearanceChanged` cũng có thể đồng bộ run size theo `style.textSize`; phải kiểm cả hai.

### Properties → view

`setSelectionProperty`:

- Xử lý `text`, `textSize`, `fontFamily`, `textAlign`, `fontWeight`, `fontStyle`, `fontUnderline` bằng cách ghi đè `userData` qua `SetValueCommand`.
- Dispatch `drawingAppearanceChanged` để rebuild markup text nếu layout đổi.
- Không gọi `applyNativeTextProperty` cho proxy/native MTEXT.
- Không gọi `applyAuthoredTextProperty` cho authored text.
- Không cập nhật `richText` theo từng run khi field justify/font thay đổi (chỉ một số nhánh trong Viewport làm việc này).

Kết luận: T05 phải thống nhất một pipeline apply, không thêm tiếp nhánh `if` trong `setSelectionProperty`.

### Panel width

`.side-panel` và `.inspector-panel` có width cố định; `.editor-layout` là flex; canvas đã có `ResizeObserver` trong `threeEditor.ts:889-892`. Vì vậy chỉ cần thay đổi width của panel là viewport tự resize, không cần viết lại canvas. Mobile dùng `position:absolute`, cần clamp riêng để panel không vượt viewport.

### Raw MTEXT

Raw string ví dụ của người dùng:

```text
{\fArial|b1|i0|c0|p34;SMALL REV TRIANGLE FOR PAPERSPACE}
```

Trong code:

- `decode.py` đọc `\f`, `\H`, `\P`… vào `geometry.text`; không tách payload.
- `text_layout.rich_characters()` bóc các control và tạo char list có style; `layout()` trả `lines` (char đã bóc) nhưng manifest chỉ gửi `geometry` + `layout`.
- `view.py` gửi `geometry.text` raw; bridge gán vào `object.userData.cadText`.
- `threeEditor.selectionProperties()` fallback sang `cadText.geometry.text`.

Kết luận: cần thêm `displayText` (và metadata format) ở converter, không sửa raw `geometry.text`. FE chỉ được dùng `displayText` cho field Contents; raw vẫn dùng cho serialize/export.

### Convert lớn

`CloudStore.run()`:

1. Tải source từ MinIO.
2. Ghi request.json.
3. Spawn `python -m cad_native convert --input ... --out artifacts`.
4. Poll process, renew lease mỗi 10s, timeout `self.timeout` (mặc định 900s).
5. Upload report/metrics/artifact/tile; `finish('succeeded')`.

Không có:

- stage/checkpoint trong job doc;
- progress event;
- resume sau restart;
- batch idempotency;
- cron/sweep 5 phút.

`Store` local mode còn đánh `failed` mọi job queued/running khi khởi động lại (`server.py:79-85`). Vì vậy T08 phải ghi rõ scope CloudStore; nếu muốn local mode resume thì làm sau, không giả định DB có sẵn.

## Phần đã có, phải tái sử dụng

| Building block | Dùng cho | Không làm lại |
|---|---|---|
| `setTextBoundsEditMode`, `prepareTextBoundsResize`, 8 grip | T01 | Không viết bộ grip/resize mới |
| `authoredTextProperties`, `applyAuthoredTextProperty` | T02/T04/T05 | Chỉ nối và sửa invariant, không tạo schema thứ hai |
| `applyNativeTextProperty`, `prepareNativeTextPropertyEditor`, `executeNativeTextCommand` | T02/T05/T07 | Dùng lại transaction/undo hiện có |
| `DrawingMTextParser`, `richTextToMText`, `normalizeRichText` | T07/T04 | Dùng cho display ↔ raw; không regex thay thế toàn chuỗi |
| `jobEvents`, `waitForJob`, `generation/revision` | T08 | Mở rộng event/progress, không thêm polling dày |
| worker lease/attempt, `reconcile()` | T08 | Thêm checkpoint/sweep, không tạo queue service mới |
| `ResizeObserver` của canvas | T06 | Chỉ đổi width panel |

## Rủi ro và câu hỏi cần chốt khi bắt đầu implement

- **T01**: native TEXT một dòng có thể bị chuyển thành MTEXT proxy khi resize. Nếu thay đổi entity type, phải có thông báo/confirm hoặc giới hạn resize cho MTEXT; không để export lặng lẽ đổi type.
- **T02**: “text mặc định” là text import từ DWG hay text mẫu tạo trong app? Plan giả định cả hai dùng chung schema; cần fixture đại diện.
- **T03**: outline theo glyph có thể đắt với text nhiều ký tự. Cần ngưỡng và fallback bbox; không tô cam để “cho dễ thấy”.
- **T04**: “justify” của CAD khác CSS justify. Cần chốt 9 attachment hay 4 align; plan ưu tiên 9 attachment cho MTEXT và ánh xạ 4 align cho TEXT.
- **T05**: apply async có thể làm Inspector hiển thị giá trị cũ nếu snapshot đến sau; cần version/cached property invalidation.
- **T06**: panel absolute trên mobile có thể che viewport; cần chiều rộng tối đa và handle không nằm ngoài màn hình.
- **T07**: MTEXT có control chưa hỗ trợ (stacked, columns, background mask) không được giả vờ sửa được; phải trả reason và giữ read-only.
- **T08**: parse DWG có thể vẫn là một pass không chia nhỏ được nếu reader chưa expose offset. Checkpoint sau parse/batch compile là scope thực tế; không hứa resume giữa parse khi chưa có bằng chứng.

## Nguồn đã đọc

- [Plan 27/10](../2026-10-27/README.md), [audit](../2026-10-27/01-audit.md), [backlog](../2026-10-27/04-consolidated-backlog.md), [WebSocket](../2026-10-27/03-user-job-websocket.md).
- [IMPLEMENTATION_STATUS](../IMPLEMENTATION_STATUS.md), các finish report 24–25/10.
- Code: `cad-native-view/src/components/ContextMenu.tsx`, `InspectorPanel.tsx`, `LayersPanel.tsx`, `src/lib/threeEditor.ts`, `src/types/editor.ts`, `src/lib/cadNativeClient.ts`, `src/lib/jobEvents.ts`, `public/Three/js/Viewport.js`, `DrawingAuthoredTextProperties.mjs`, `DrawingTextFrameRenderer.mjs`, `DrawingMTextParser.mjs`, `DrawingRichText.mjs`.
- Converter: `cad_native/decode.py`, `text_layout.py`, `view.py`, `conversion.py`, `cloud.py`, `server.py`, `job_events.py`.
