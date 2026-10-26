# Plan text layer, Properties và i18n

Phạm vi: **T01–T07 + T09**. T08 nằm trong [plan convert file lớn](03-large-file-resumable-conversion.md). Tất cả trạng thái dưới đây là `todo`/`partial`/`investigating`; không phải báo cáo đã hoàn thành.

Thứ tự dependency:

```text
T07 (display text) ─┐
T03 (selection)    ─┼─> T02 (property schema) ─> T05 (apply sync) ─> T01 (resize action)
T04 (justify)      ─┘                                      │
T06 (panel resize) ────────────────────────────────────────┴─> T09 (locale gate)
```

T01 có thể làm song song T02 nếu dùng chung capability `text` trong snapshot; nhưng không được thêm mục Resize trước khi có `canResize` đúng cho native TEXT/MTEXT.

## Contract chung cho text/Properties

Đây là contract **đề xuất**, chưa có trong runtime. Khi implement phải cập nhật type, snapshot, Inspector và test cùng lúc.

### 1. Property row

Mở rộng `EditorProperty` (hiện ở `src/types/editor.ts:64-72`) thành:

```ts
type EditorPropertyKind = 'text' | 'number' | 'select' | 'color' | 'boolean';

interface EditorPropertyOption {
  value: string | number;
  label: string; // localized label, không phải raw CAD code
}

interface EditorProperty {
  key: string;                 // key apply, ví dụ 'attachment', 'textHeight'
  nativeKey?: string;          // key native/converter, nếu khác
  label: string;               // fallback label
  value: string | number | boolean;
  kind: EditorPropertyKind;
  editable: boolean;
  options?: EditorPropertyOption[];
  group?: 'general' | 'text' | 'readonly';
  supported?: boolean;
  reason?: string;             // lý do read-only/không hỗ trợ, đã dịch
  varies?: boolean;            // multi-select khác giá trị
}
```

`InspectorPanel` phải render theo `kind/options/supported/reason`, bỏ các nhánh đặc cách `textAlign`/`fontWeight` hiện tại hoặc giữ chúng như fallback có kiểm soát.

### 2. Text capability trong snapshot

Thêm vào `EditorSnapshot`:

```ts
text: {
  mode: 'authored' | 'text' | 'mtext' | 'unsupported';
  canResize: boolean;
  resizing: boolean;
  editableContents: boolean;
  issues: string[]; // mã lỗi/format chưa hỗ trợ, không phải raw control
} | null;
```

Quy tắc:

- `canResize = true` chỉ khi chọn **đúng một** text editable (không phải dimension/leader label, attribute, block text không có identity, hoặc read-only display).
- `resizing` là trạng thái của `textBoundsEditMode`, để menu có checkmark và label động.
- `editableContents = false` nếu parser báo control chưa hỗ trợ; field vẫn hiển thị `displayText` nhưng read-only kèm reason.
- Không dùng `snapshot.selection[0].type` thô để quyết định; phải dùng cùng logic `isEditableTextDrawingObject`/`isTextDrawingObject` trong runtime.

### 3. Nguồn sự thật

| Dữ liệu | Nguồn canonical | UI được làm gì |
|---|---|---|
| Nội dung TEXT/MTEXT | `geometry.text`/native raw trong userData | Chỉ sửa qua apply pipeline; field Contents dùng `displayText` dẫn xuất |
| Justify/attachment | native property hoặc `nativeTextPropertyEdits.attachment` | Sửa anchor/paragraph align, không sửa run style |
| Font/size/color/bold/italic/underline | Từng run trong `richText` hoặc native property | Sửa đúng run/field, không ép toàn bộ text |
| BBox/width/height | `editData.points` + attachment/anchor | Chỉ thay khung/wrap; không scale glyph |
| Selection highlight | `selectionHighlight` helper | Không ghi ngược vào material/text color/export |

Không được coi giá trị đang hiển thị trong DOM là nguồn sự thật. Mọi apply phải đọc canonical state, cập nhật transaction/undo rồi mới phát snapshot.

---

## T01 — Resize bbox chỉ cho text trong menu chuột phải

**Trạng thái / ưu tiên:** `todo` / P0.

**Yêu cầu và case tái hiện:**

- Chuột phải một text đang chọn → có mục **Resize** (text box); bấm vào hiện frame + 8 grip để kéo bbox.
- Chuột phải line/circle/polyline/block/dimension → không có mục Resize.
- Chọn nhiều đối tượng hoặc text read-only → mục Resize ẩn hoặc disabled kèm lý do; không mở grip cho geometry.
- Kéo bbox không làm thay đổi font size; với MTEXT thay đổi width/wrap theo đúng attachment.

**Hiện trạng có bằng chứng:**

- `Viewport.js:557-568` có `setTextBoundsEditMode`, `syncTextWidthGrip`, `startTextBoundsResize`; `Viewport.js:2404-2426` đã xử lý resize bounds và commit qua `SetDrawingTextCommand`.
- `threeEditor.ts` không expose method/action này; `ContextMenu.tsx:146-206` chỉ có Move/Rotate/Scale/Mirror/Erase.
- `textBoundsEditMode` hiện không có đường bật từ React, nên coi là **partial/unreachable**, không phải tính năng đã có.

**Chưa xác minh:**

- Hành vi với native TEXT một dòng và text import qua proxy; `prepareTextBoundsResize` có thể chuyển TEXT → MTEXT.
- Có cần resize nhiều text cùng lúc không; plan mặc định chỉ một.

**Module/contract liên quan:**

- `src/types/editor.ts`: thêm `text` capability và method `setTextBoundsEditMode`/`toggleTextResize`.
- `src/lib/threeEditor.ts`: expose method, action `RESIZE_TEXT`, snapshot state, reset khi selection/mode đổi.
- `src/components/ContextMenu.tsx`: thêm mục menu, icon, trạng thái active, chỉ render khi `snapshot.text?.canResize`.
- `public/Three/js/Viewport.js`: đảm bảo mode hiển thị frame/grip, tắt transform gizmo, commit/undo; không sửa thuật toán nếu không cần.
- `src/i18n/*`: `menu.resizeText`, `menu.resizeTextActive`, `menu.resizeTextUnavailable`, `properties.resizeHint`, `textResize.*`.

**Các bước dự kiến:**

1. Thêm capability `text` vào snapshot, tính từ đúng một text editable; trả `mode`, `canResize`, `resizing`, `editableContents`, `issues`.
2. Thêm `setTextBoundsEditMode` vào `ThreeEditorHandle` và method toggle; khi bật: đóng menu, clear transform mode, bật frame/grip; khi tắt/Esc/selection clear: đóng frame, trả gizmo bình thường.
3. Thêm action `RESIZE_TEXT` vào `threeEditor.action`; ContextMenu gọi action và không tự gọi method riêng. Menu hiện checkmark/`aria-checked` khi đang resize.
4. Chỉ hiện mục khi `snapshot.text?.canResize`; với multi-select/non-text, ẩn hoàn toàn (không disabled để tránh menu dài) hoặc disabled có title lý do — chốt một cách và test.
5. Khi selection đổi sang object khác, tắt resize của object cũ; không để grip treo. Khi đổi drawing mode, mở modal, load file mới hoặc read-only: tắt.
6. Với native text chưa có `editData.points`, gọi `prepareTextBoundsResize`; nếu proxy làm đổi entity type, hiện cảnh báo localized và yêu cầu xác nhận trước khi commit, hoặc chặn resize nếu không bảo toàn được type.
7. Đảm bảo resize không đổi `textSize`/run style; chỉ đổi `editData.points`, width/height và reflow. Commit qua transaction hiện có; undo/redo phải trả cả frame lẫn glyph.
8. Thêm test component/unit cho menu và Playwright click chuột phải thật; thêm test runtime cho 8 grip nếu harness hiện có.

**Acceptance / evidence:**

- Right-click line/circle/polyline/block: **không** có Resize; right-click một text editable: có Resize, bấm hiện đúng 8 grip + frame.
- Kéo từng grip: bbox/wrap thay đổi; `fontSize`/run textSize giữ nguyên; text không bị scale đồng nhất.
- Esc hủy; chọn object khác hoặc đổi tool đóng mode; Undo trả đúng trạng thái trước resize; export sau resize khớp viewport.
- Text xoay, MTEXT nhiều dòng, authored TEXT và text import đều được kiểm ít nhất một case.
- Read-only/large display: Resize không xuất hiện hoặc bị chặn rõ.
- 9 locale cho menu/tooltip/aria; keyboard Enter/Space hoạt động; focus không kẹt trong menu.

**Dependency / giới hạn / bước tiếp theo:**

- Phụ thuộc T02/T05 cho text capability và apply ổn định; có thể dùng capability tối thiểu trước.
- Nếu native TEXT → MTEXT conversion không được chấp nhận, giữ Resize chỉ cho authored text/MTEXT và ghi limitation; mở task riêng cho TEXT single-line.
- Không thêm nút resize vào toolbar nếu người dùng chỉ yêu cầu chuột phải; có thể thêm sau nếu cần discoverability.

---

## T02 — Text vẽ mới có đủ thuộc tính như text mặc định/import

**Trạng thái / ưu tiên:** `partial` / P0.

**Yêu cầu và case tái hiện:**

- Dùng công cụ TEXT vẽ một text, chọn lại: Properties phải có cùng bộ field như text mặc định/import: Contents, Style/Font, Justify/Attachment, Text height, Rotation, Line space factor/distance, Defined width/height, Bold/Italic/Underline; các field chưa hỗ trợ hiện read-only kèm lý do.
- Không có hai field “Text alignment” và “Justify” mâu thuẫn nhau; một field canonical cho mỗi loại text.
- Text vẽ mới và text import cùng schema, khác nhau ở capability/field read-only.

**Hiện trạng có bằng chứng:**

- `DrawingAuthoredTextProperties.mjs:16-38` đã có builder 15 row, gồm `contents`, `styleName`, `annotative`, `attachment`, `direction`, `textHeight`, `rotation`, `lineSpacingFactor`, `lineSpacingDistance`, `lineSpacingStyle`, `backgroundMask`, `width`, `definedHeight`, `columnType`, `textFrame`.
- Builder này không được gọi từ `src`; `threeEditor.ts:592-643` chỉ push 7 field cơ bản; Inspector không render `options`/`supported`/`reason`.
- `prepareAuthoredTextProperties` là async (load font/cap height), nên không thể gọi đồng bộ trong `selectionProperties()` hiện tại.

**Chưa xác minh:**

- “Text mặc định” là text import hay text mẫu; cần fixture cả hai.
- Field nào thực sự sửa được trên authored text mà không phá wrap/anchor; `definedHeight` hiện do grip quyết định.

**Module/contract liên quan:**

- `src/types/editor.ts`: property metadata/options/reason/group; text capability.
- `src/lib/threeEditor.ts`: `textProperties` builder, cache async prepare, merge native/authored/basic; snapshot version.
- `src/components/InspectorPanel.tsx`: generic select/number/boolean/text renderer; section `Text`; read-only reason; mixed values.
- `public/Three/js/DrawingAuthoredTextProperties.mjs`: chuẩn hóa row, map `attachment` ↔ 9 options, bỏ duplicate `textAlign`.
- `public/Three/js/Viewport.js`: expose `prepareAuthoredTextProperties`/`authoredTextProperties` cho snapshot; cache/invalidate.
- `src/i18n/*`: label cho 15 row, option Top/Middle/Bottom × left/center/right, reason unsupported.

**Các bước dự kiến:**

1. Chốt schema text chung (bảng dưới) và map cho `authored`, `TEXT`, `MTEXT`; không hiển thị row nếu mode không áp dụng.
2. Thêm builder async/có cache trong `threeEditor`: khi selection là authored text, gọi `prepareAuthoredTextProperties` một lần (load font/cap), rồi merge rows vào snapshot; invalidate cache khi object đổi hoặc apply.
3. Chuyển `authoredTextProperties` sang trả metadata đầy đủ (`options`, `supported`, `reason`, `nativeKey`, `editor` kind). Không đổi giá trị canonical.
4. Với imported native text, dùng native property rows nếu có; nếu thiếu, fallback schema basic nhưng đánh dấu `mode`/reason. Không bịa native value.
5. Map justify:
   - MTEXT/authored text có frame: `attachment` 1–9, label địa phương `Top/Middle/Bottom` + `Left/Center/Right`.
   - TEXT một dòng: horizontal align (left/center/right) + vertical baseline nếu có; không hiện attachment 9 nếu không áp dụng.
   - Không hiện đồng thời `textAlign` và `attachment`; nếu cần giữ `textAlign` cho paragraph nội bộ, đặt dưới nhóm nâng cao/read-only.
6. Inspector render `select` từ `options`, `number` với step/any, `boolean` checkbox; field `supported:false` hiện text + lý do, không render input giả.
7. Multi-select: field khác nhau hiện `*VARIES*`; chỉ apply khi tất cả target cùng mode và field hỗ trợ; nếu không, reject có message localized.
8. Test snapshot cho authored text sau khi vẽ, sau khi chọn lại, sau khi đổi font/size; test imported TEXT/MTEXT cùng schema.

**Bảng property mục tiêu:**

| Nhóm | Key | Kind | Authored | TEXT | MTEXT | Ghi chú |
|---|---|---|---|---|---|---|
| General | name, entityType, handle, layer, color, position, rotation, opacity | text/number/color | có | có | có | Giữ row chung hiện tại |
| Text | contents | text | có | có | có | Giá trị lấy từ `displayText` (T07), không raw |
| Text | styleName/fontFamily | select | có | có | có | Font list hiện có; style name native nếu có |
| Text | justify/attachment | select | có | map 4 align | 9 attachment | Không duplicate với textAlign |
| Text | textHeight | number | có | có | có | Không ghi đè run khác (T04) |
| Text | rotation | number | có | có | có | WCS/OCS theo mode |
| Text | lineSpacingFactor | number | có | — | có | Read-only nếu nguồn không hỗ trợ |
| Text | lineSpacingDistance | number | có | — | có | Đồng bộ với factor theo invariant |
| Text | width | number | có | — | có | Thay frame/wrap |
| Text | definedHeight | number | read-only | — | read-only | Do grip/frame quyết định; hiện lý do |
| Text | bold/italic/underline | boolean | có | có | có | Per-run nếu richText; global nếu plain |
| Unsupported | annotative, direction, backgroundMask, columns, textFrame, lineSpacingStyle | text | read-only | read-only | read-only | Hiện reason localized; không giả sửa |

**Acceptance / evidence:**

- Vẽ TEXT mới, chọn lại: danh sách field khớp bảng; `Contents`, font, text height, justify, rotation sửa được; `definedHeight`/unsupported read-only có lý do.
- Text import TEXT/MTEXT hiện cùng nhóm field; không lộ raw control; `*VARIES*` đúng khi multi-select.
- Đổi justify từ `Top left` sang `Bottom right`: anchor/frame đổi, run size/font không đổi.
- Không còn hai row “Text alignment” và “Justify” cùng lúc; label/option đủ 9 locale.
- Snapshot test/Playwright chứng minh field được render từ metadata, không hard-code theo tên object.

**Dependency / giới hạn / bước tiếp theo:**

- Phụ thuộc T07 cho Contents và T04 cho invariant run style; T05 cho apply.
- Chỉ hiển thị field hỗ trợ thật; không “giả lập” annotative/background/columns nếu writer/native replay chưa làm được.
- Nếu async property builder làm chậm selection, cache theo object UUID + revision; không block toàn bộ snapshot.

---

## T03 — Chọn text chỉ highlight viền, không tô cam

**Trạng thái / ưu tiên:** `investigating` / P0.

**Yêu cầu và case tái hiện:**

- Chọn một text (một màu hoặc nhiều run màu): màu chữ nguồn không đổi; chỉ có outline/khung cam bên ngoài hoặc viền glyph.
- Không tô kín glyph bằng cam; không đổi material/texture gốc; export không chứa highlight.
- Text nhiều dòng, xoay, font stroke/SHX và text import đều dùng cùng quy tắc.

**Hiện trạng có bằng chứng:**

- `Viewport.js:230-231` tạo `selectionLineMaterial` màu cam cho outline.
- `Viewport.js:5123-5124` bỏ `Box3Helper` cho markup text.
- `Viewport.js:5188-5193` tạo `MeshBasicMaterial({ map: source.material.map, color: 0xff7a00, opacity: 0.9 })` cho `markupTextOutline`; đây là overlay màu cam phủ kín glyph.
- Với imported text, `getSelectionEdgeGeometry` đã có nhánh text boundary; có thể dùng lại thay vì mesh fill.

**Chưa xác minh:**

- Tỷ lệ lỗi người dùng thấy là text authored hay imported; cần file/handle/ROI.
- Chi phí tính boundary cho text nhiều ký tự; cần ngưỡng/fallback.

**Module/contract liên quan:**

- `public/Three/js/Viewport.js`: nhánh `markupTextOutline` trong `updateSelectionHighlight`; `getSelectionEdgeGeometry`; `addSelectionOverlay`.
- `public/Three/js/DrawingTextRendering.mjs`: boundary/glyph mesh identification.
- `public/Three/js/DrawingSelectionGeometry.mjs` (nếu có helper phù hợp).
- `src` không cần đổi nếu runtime tự cập nhật; snapshot only.

**Các bước dự kiến:**

1. Tái hiện trên file thật: chọn text, ghi ảnh và material/màu trước/sau; xác định overlay nào đang tô.
2. Bỏ nhánh tạo `MeshBasicMaterial` màu cam cho text fill. Thay bằng một trong:
   - `Wireframe`/`LineSegments` từ boundary glyph (ưu tiên khi đã có `getSelectionTextBoundaryGeometry`), hoặc
   - outline khung text (`editData.points`) nếu boundary quá đắt/không có.
3. Giữ `selectionLineMaterial` làm outline; không dùng `source.material.map` cho overlay; không gán `source.material.color`.
4. Cap số glyph/đoạn outline theo ngưỡng; nếu vượt, dùng bbox/frame và ghi lý do trong code/comment. Không tạo triệu triệu segment.
5. Đảm bảo `updateSelectionHighlightGeometry` cập nhật overlay khi text reflow/resize nhưng không làm đổi màu gốc.
6. Kiểm overlay không bị đưa vào `captureSnapshot`/export (selectionHighlight nằm ngoài scene hoặc bị lọc sẵn).
7. Test: text một màu, nhiều run màu, xoay, multi-line, imported và authored; so màu pixel/material trước/sau.

**Acceptance / evidence:**

- Chọn text đỏ/xanh/trắng: pixel/material màu chữ giữ nguyên; chỉ có viền cam (hoặc khung) bao ngoài.
- Không còn mesh fill cam; ảnh trước/sau cùng camera/ROI.
- Text nhiều dòng/rotated vẫn thấy outline đúng; không lẫn triangle web của mesh.
- Export SVG/PDF/CADVIEW sau khi chọn không có màu cam/highlight; selection state không làm dirty.
- Test đơn vị/Playwright kiểm overlay type (line/edge, không phải mesh fill) nếu harness cho phép; nếu không, ghi rõ kiểm bằng ảnh/material snapshot.

**Dependency / giới hạn / bước tiếp theo:**

- Độc lập với T02/T05; nên làm sớm.
- Với text rất lớn hoặc glyph mesh phức tạp, outline có thể đắt; fallback bbox phải được chấp nhận thay vì tô cam.
- Không sửa màu text trong `Properties` để “đổi highlight”; highlight không phải source color.

---

## T04 — Đổi justify giữ nguyên style/size từng run

**Trạng thái / ưu tiên:** `investigating` / P0.

**Yêu cầu và case tái hiện:**

- Text có nhiều run: “chữ to”, “chữ nhỏ”, font/style khác nhau trong cùng hoặc nhiều paragraph. Đổi justify left/center/right/justify hoặc attachment chỉ đổi vị trí/anchor, **không** gom tất cả về một size/font.
- Undo trả đúng style trước; export giữ đúng run style và vị trí.
- Áp dụng cho authored text và MTEXT import; TEXT một dòng dùng align phù hợp.

**Hiện trạng có bằng chứng:**

- `DrawingTextFrameRenderer.mjs:15` (`documentFor`) áp `runs: p.runs.map(r => ({...r, textSize: Number(data.nativeTextPropertyEdits?.textHeight) || r.textSize}))` cho mọi run.
- `Viewport.js:2311` trong `applyAuthoredTextProperty` ghi `data.nativeTextPropertyEdits.textHeight = data.textSize` bất kể key đang sửa.
- `layoutRichText` trong `DrawingRichText.mjs` giữ `textSize` theo run; vấn đề nằm ở override trước khi layout, không phải justify distribution.
- `drawingAppearanceChanged` cũng có nhánh đồng bộ run textSize theo `style.textSize`; cần kiểm cả hai đường.

**Chưa xác minh:**

- UI hiện gọi `applyAuthoredTextProperty` hay `setSelectionProperty`; có thể có hai đường cùng gây lỗi.
- Trường hợp `styleName`/`textHeight` hợp lệ cần đổi toàn bộ run hay chỉ run được chọn; chốt theo hành vi CAD/property.

**Module/contract liên quan:**

- `public/Three/js/DrawingTextFrameRenderer.mjs`.
- `public/Three/js/Viewport.js` (`applyAuthoredTextProperty`, `drawingAppearanceChanged`).
- `public/Three/js/DrawingRichText.mjs` (`layoutRichText`, `normalizeRichText`).
- `src/lib/threeEditor.ts` (`setSelectionProperty` cho textAlign/font/size).
- Tests: converter/JS unit cho rich text, Playwright visual.

**Các bước dự kiến:**

1. Tái hiện bằng fixture text có run size/font/color khác nhau; chụp run array trước/sau khi đổi justify.
2. Bỏ override `textHeight` toàn cục trong `documentFor`; chỉ áp text height khi có cờ explicit (`textHeightExplicit`/`nativeTextPropertyEdits.textHeightSource === 'user'`). Mặc định dùng `r.textSize`.
3. Trong `applyAuthoredTextProperty`: chỉ ghi `nativeTextPropertyEdits.textHeight` khi key là `textHeight` (hoặc `styleName` thay đổi size theo semantics); với `attachment`/`width`/`lineSpacing*`/contents, giữ nguyên run size/font.
4. Với `attachment`: cập nhật `textAlign`/paragraph align và `textFrameAnchor`/points; không map lại run style.
5. Với `textHeight` toàn cục: nếu người dùng chọn “toàn bộ text”, scale mọi run theo tỉ lệ hiện tại (không gán cùng một size tuyệt đối); nếu chỉ một run, chỉ sửa run đó. Ghi rõ trong UI/label.
6. Kiểm `drawingAppearanceChanged`: không gán `style.textSize` cho mọi run khi chỉ đổi align; chỉ đồng bộ run khi user thực sự đổi size.
7. Thêm regression test:
   - runs `[2, 5, 8]` cùng paragraph; đổi left→center→right→justify; assert textSize/font/bold giữ nguyên, x thay đổi.
   - nhiều paragraph align khác nhau; `\P`/hard break được giữ.
   - MTEXT import có inline `\H`, `\f`, `\c`; justify không làm mất.
8. Kiểm export SVG/PDF/DWG snapshot: vị trí và size từng run khớp viewport; không flatten style.

**Acceptance / evidence:**

- Case mixed size: sau justify, `textSize` từng run không đổi (đo numeric), font/weight/style không đổi; chỉ `x`/anchor đổi.
- Justify 4 hướng + attachment 9: hoạt động đúng; không có run nào bị “gom” về size mặc định.
- Undo/redo trả đúng style; export giữ run style; reload vẫn đúng.
- Text imported MTEXT và authored text đều qua; TEXT một dòng không bị ép attachment 9 không hợp lệ.
- Có ảnh/giá trị run trước/sau và test tự động; không chỉ nhìn “có vẻ đúng”.

**Dependency / giới hạn / bước tiếp theo:**

- Làm trước T02/T05 để schema mới không dựa trên hành vi sai.
- CSS `justify` chỉ áp cho paragraph nhiều dòng; CAD attachment vẫn là anchor hình học. Không dùng CSS justify thay attachment.
- Nếu native MTEXT dùng line spacing factor để suy ra size, phải giữ công thức hiện có và test riêng; không sửa line spacing trong task này ngoài việc bảo toàn.

---

## T05 — Sửa Properties phải cập nhật view ngay

**Trạng thái / ưu tiên:** `partial` / P0.

**Yêu cầu và case tái hiện:**

- Sửa Contents/font/size/justify/color/width/rotation trong Properties → viewport cập nhật ngay, selection outline/frame khớp, snapshot/export phản ánh giá trị mới; không cần chọn lại hoặc reload.
- Undo/redo cập nhật cả viewport và field Properties.
- Multi-select: field chung apply cho tất cả; field khác nhau không bị ghi đè bằng default.

**Hiện trạng có bằng chứng:**

- `InspectorPanel.tsx:107-126` gọi `editor.setSelectionProperty`.
- `threeEditor.ts:1861-1955` chỉ xử lý 7 key text, dùng `SetValueCommand` + dispatch `drawingAppearanceChanged`; không gọi `applyAuthoredTextProperty`/`applyNativeTextProperty`.
- `Viewport.js` có `applyAuthoredTextProperty` và `applyNativeTextProperty` nhưng không có call site từ React; native MTEXT proxy có transaction riêng.
- `drawingAppearanceChanged` rebuild markup text trong một số trường hợp nhưng không phải mọi property native.

**Chưa xác minh:**

- Field nào người dùng thấy “không cập nhật”: text color, font, size, justify, width hay content; cần quay màn hình/Network/console.
- Native text proxy có identity mới sau transaction; Inspector có giữ selection đúng không.

**Module/contract liên quan:**

- `src/lib/threeEditor.ts`: `setSelectionProperty` → `applyTextProperty` async; expose trạng thái pending/error.
- `src/components/InspectorPanel.tsx`: commit on blur/Enter, pending, error, refresh value; không remount mất focus.
- `public/Three/js/Viewport.js`: `applyAuthoredTextProperty`, `applyNativeTextProperty`, `applyWrappedTextProperty`, `executeNativeTextCommand`.
- `src/types/editor.ts`: property metadata, apply result.
- Tests: Playwright property edit; runtime unit/visual.

**Các bước dự kiến:**

1. Viết một dispatcher duy nhất `applySelectionProperty(object, key, value)`:
   - general key → command hiện có;
   - authored text key → `prepareAuthoredTextProperties` nếu cần, rồi `applyAuthoredTextProperty`;
   - native text key → `prepareNativeTextPropertyEditor`/`applyNativeTextProperty`/`applyWrappedTextProperty`;
   - key không hỗ trợ → lỗi localized, không ghi userData.
2. Đổi `setSelectionProperty` thành async hoặc trả `Promise<ApplyResult>`; Inspector hiện pending, disable input trong lúc apply, hiện lỗi; chỉ commit khi blur/Enter, không apply mỗi keystroke.
3. Sau apply: cập nhật `object.userData`/native edits, rebuild glyph/frame, `signals.objectChanged`, `updateSelectionHighlight`, `scheduleSnapshot`; invalidate property cache. Không giữ reference `before` cũ.
4. Xử lý native proxy: nếu transaction thay object/selection, cập nhật `selection`/`editor.selected` và phát snapshot mới; Inspector không được ghi vào object đã bị remove.
5. Undo/redo: subscribe history; khi undo, rebuild inspector value từ canonical (không cache draft cũ). Test undo sau từng field.
6. Multi-select: kiểm tất cả target cùng mode/field; field `*VARIES*` không tự gán; nếu apply một field cho nhiều object, gom transaction/undo đúng.
7. Test:
   - authored text: contents, font, size, justify, width, rotation;
   - native MTEXT: contents, attachment, textHeight, width;
   - text color/opacity;
   - undo/redo và export snapshot;
   - multi-select 2 text cùng/khác giá trị.

**Acceptance / evidence:**

- Mỗi field sửa được trong bảng T02 cập nhật viewport ngay (<1 frame sau commit), không cần chọn lại.
- Properties hiển thị đúng giá trị canonical sau apply; không còn draft cũ; lỗi hiện localized và giữ giá trị trước.
- Undo/redo cập nhật cả view và field; redo không mất style.
- Native MTEXT proxy và authored text đều qua; multi-select không ghi đè `*VARIES*`.
- Export/download sau apply khớp view; selection highlight không làm đổi màu.
- 9 locale cho trạng thái pending/error/applied; keyboard Enter/Escape hoạt động.

**Dependency / giới hạn / bước tiếp theo:**

- Phụ thuộc T02 (metadata/apply target) và T04 (invariant style).
- Nếu native property chưa hỗ trợ (columns/background/…) thì trả read-only reason, không giả apply.
- Apply async phải có timeout/abort khi selection đổi hoặc file đóng; tránh promise cũ ghi đè object mới.

---

## T06 — Kéo rộng Properties panel và Layers panel

**Trạng thái / ưu tiên:** `todo` / P1.

**Yêu cầu và case tái hiện:**

- Properties panel và Layers panel có thể kéo rộng/thu hẹp độc lập; nhiều thông tin không bị cắt.
- Có min/max hợp lý; không che viewport quá mức; nhớ kích thước sau reload.
- Bàn phím, mobile và cả hai panel mở cùng lúc dùng được.
- “Modal properties” được hiểu là Properties panel hiện tại; nếu cần modal thật, đổi scope.

**Hiện trạng có bằng chứng:**

- `app.scss:467-487`: `.side-panel width: 236px`, `.inspector-panel width: 244px`, `flex-shrink: 0`.
- Mobile `app.scss:1654-1667`: panel `position:absolute`, width 204px.
- Canvas đã có `ResizeObserver` (`threeEditor.ts:889-892`), nên panel width đổi sẽ tự resize viewport.
- Không có drag handle, state width hay localStorage.

**Chưa xác minh:**

- Người dùng muốn kéo cả hai panel hay chỉ Properties; plan làm cả hai.
- Có cần double-click reset hoặc preset width không; plan thêm reset nhỏ.

**Module/contract liên quan:**

- `src/App.tsx`: state/atom width cho hai panel; className/style width.
- `src/components/LayersPanel.tsx`, `InspectorPanel.tsx`: nhận width + render handle, hoặc wrapper `ResizablePanel`.
- `src/state/workspace.ts`: thêm UI atom nếu cần persist trong session; localStorage cho reload.
- `src/styles/app.scss`/`editorControls.scss`: handle, cursor, mobile clamp.
- `src/i18n/*`: `panel.resize`, `panel.resetWidth`, `panel.width`.

**Các bước dự kiến:**

1. Tạo hook/component `PanelResizeHandle` dùng pointer events + `setPointerCapture`; `role="separator"`, `aria-orientation="vertical"`, `aria-valuenow/min/max`, keyboard ArrowLeft/Right.
2. State width trong App (hoặc Jotai UI atom), default 236/244; min 200; max `Math.min(640, window.innerWidth * 0.45)`; clamp khi window resize.
3. Kéo handle trái của Properties (hoặc phải của Layers) theo hướng tăng/giảm; panel đối diện không nhảy; viewport flex còn lại.
4. Double-click reset default; lưu localStorage key riêng (`cad-native-view.layersWidth`, `propertiesWidth`); đọc/validate khi mount.
5. Mobile: panel absolute, handle vẫn kéo được trong max viewport; không vượt quá chiều rộng màn hình; có thể ẩn handle nếu touch target quá nhỏ, nhưng phải có cách mở rộng.
6. CSS: handle width 6-8px, vùng bắt 12px, cursor `col-resize`, hover/focus; `touch-action:none`; không đè scrollbar.
7. Test: Playwright drag, keyboard, reload persistence, mobile viewport, cả hai panel; unit clamp function.

**Acceptance / evidence:**

- Kéo Properties rộng ra: panel tăng, viewport thu hẹp, canvas vẫn render đúng; kéo Layers độc lập.
- Min/max giữ; không thể kéo âm/che toàn bộ; window resize clamp đúng.
- Double-click reset; reload giữ width; localStorage invalid bị bỏ qua.
- Keyboard focus handle, ArrowLeft/Right thay đổi width; aria values đúng; 9 locale tooltip/label.
- Mobile 375px/768px: panel không tràn, handle dùng được hoặc có fallback; không horizontal scroll.
- Không phá layout khi chỉ một panel mở hoặc cả hai đóng.

**Dependency / giới hạn / bước tiếp theo:**

- Độc lập với T01–T05/T07; có thể làm song song.
- Nếu sau này cần Properties modal thật, tách task mới; không trộn với panel resize.
- Không lưu width vào backend/account; đây là preference UI local.

---

## T07 — Converter trả text hiển thị, không lộ raw MTEXT trong Properties

**Trạng thái / ưu tiên:** `todo` / P0.

**Yêu cầu và case tái hiện:**

- Với MTEXT raw `{\fArial|b1|i0|c0|p34;SMALL REV TRIANGLE FOR PAPERSPACE}`, Properties phải hiển thị `SMALL REV TRIANGLE FOR PAPERSPACE` (đúng nội dung nhìn thấy), không hiện chuỗi control.
- Field này cho phép sửa; sửa xong viewport/export cập nhật, không làm mất style của các run khác nếu có.
- Raw vẫn được giữ để serialize/export; không thay bằng display text ở canonical.

**Hiện trạng có bằng chứng:**

- `decode.py:306` đọc MTEXT raw vào `geometry.text`.
- `view.py:233` gửi `geometry` nguyên vào manifest `texts`; không có `displayText`.
- `text_layout.py:114-161` `rich_characters()` bóc control và trả char/style; `layout()` (dòng 157-244) trả `lines`, `inkBounds`, `issues`; manifest đã có `layout`.
- `threeEditor.ts:594-599` fallback `String(object.userData.text ?? text?.text ?? '')`; với imported text, `text` raw.
- `DrawingMTextParser.mjs` có thể parse MTEXT thành rich doc; `DrawingRichText.mjs` có `richTextToMText` để serialize.
- `DrawingBlockText.mjs` đã có logic lấy payload/giữ prefix-suffix cho block text; có thể tham khảo, không copy mù.

**Chưa xác minh:**

- Entity/handle và raw string thực tế; có thể là TEXT chứa `{...}` hoặc MTEXT nhiều run.
- Mức format cần giữ khi sửa: một run hay nhiều run; control nào chưa hỗ trợ.

**Module/contract liên quan:**

- `cad_native/text_layout.py`: thêm hàm dẫn xuất display text từ `layout`/`rich_characters`; giữ raw.
- `cad_native/view.py`: thêm field vào `texts[]`; không đổi `geometry.text`.
- `cad-native-converter/integration/threejsview.mjs` + `cad-native-view/public/cad-native/threejsview.mjs`: giữ field qua bridge.
- `src/lib/threeEditor.ts`: dùng `displayText` cho property Contents; `textFormat`/`issues`.
- `public/Three/js/DrawingMTextParser.mjs`, `DrawingRichText.mjs`, `DrawingBlockText.mjs`: parse/serialize khi sửa.
- `src/i18n/*`: `properties.contents`, `properties.rawContents`, `properties.textFormatUnsupported`.

**Đề xuất field manifest (chưa chốt runtime):**

```json
{
  "entityId": "...",
  "geometry": { "kind": "MTEXT", "text": "{\\fArial|b1...}" },
  "displayText": "SMALL REV TRIANGLE FOR PAPERSPACE",
  "displayLines": ["SMALL REV TRIANGLE FOR PAPERSPACE"],
  "textFormat": "rich",
  "textIssues": []
}
```

- `geometry.text` giữ raw canonical.
- `displayText` là payload người dùng thấy, nối các line bằng `\n`; decode `%%d/%%p/%%c`, `\P`, `\~`, `\U+XXXX`, bỏ group/format control.
- `textFormat`: `plain` (TEXT/không control), `rich` (MTEXT parse được), `unsupported` (control chưa hỗ trợ). `textIssues` là mã, không phải raw.
- Có thể thêm `textRuns` nếu cần edit style từng run; plan ưu tiên dùng parser hiện có thay vì gửi thêm payload lớn.

**Các bước dự kiến:**

1. Viết hàm `display_text(lines)` trong `text_layout.py`: nối char theo line, giữ newline; bỏ control đã bóc; trả cả `issues`.
2. Thêm `displayText`, `displayLines`, `textFormat`, `textIssues` vào `texts[]` manifest; cập nhật schema/contracts và bridge copy.
3. FE property `text`/`contents` dùng `displayText` trước, fallback `layout.lines` nếu artifact cũ chưa có field; tuyệt đối không fallback raw khi `displayText` có sẵn. Với artifact cũ, hiện read-only/cảnh báo thay vì raw.
4. Edit contents:
   - TEXT: thay raw text (escape nếu cần), giữ style/height.
   - MTEXT plain/rich: parse raw thành doc (nếu chưa có), thay payload theo thuật toán giữ run:
     - nếu new text = old display khi normalize: no-op;
     - nếu không, duyệt run cũ theo độ dài ký tự, điền new text vào run hiện có; ký tự mới inherit run gần nhất; run rỗng bỏ;
     - serialize bằng `richTextToMText` với base height hiện tại; giữ paragraph/line spacing/align.
   - Nếu `textFormat=unsupported` hoặc parser reason: field read-only + localized reason; không cho sửa để tránh mất control.
5. Không hiện raw control trong UI mặc định; nếu cần debug, có row “Native source” read-only trong nhóm advanced (không bắt buộc). Không đưa raw vào label/tooltip mặc định.
6. Test converter với raw mẫu; test bridge; test FE property contents và edit; test roundtrip MTEXT nhiều run; test control unsupported; test artifact cũ.

**Acceptance / evidence:**

- Với raw mẫu, Properties hiển thị đúng `SMALL REV TRIANGLE FOR PAPERSPACE`; không có `{\f`, `|b1`, `\H`, `\c`.
- Sửa text → viewport cập nhật, export MTEXT/DXF/SVG/PDF (trong profile hỗ trợ) giữ nội dung; raw mới hợp lệ.
- MTEXT có bold/italic/color/size inline: sửa phần text không làm mất style của các đoạn không đổi; ít nhất một test roundtrip.
- Control chưa hỗ trợ: field read-only, reason localized; không mất dữ liệu khi mở lại.
- TEXT thường và MTEXT đều qua; không lộ raw; 9 locale.
- Có fixture raw/expected display và test tự động; ảnh trước/sau nếu cần.

**Dependency / giới hạn / bước tiếp theo:**

- Phụ thuộc T05 để apply; T02 để render property. Converter field có thể làm trước.
- Chưa hứa hỗ trợ mọi control MTEXT (stacked, columns, background, fields). Các control này phải được báo là unsupported, không bị âm thầm bỏ.
- Nếu `displayText` rỗng nhưng raw có control (ví dụ chỉ là mask), hiển thị rỗng + reason, không fallback raw.

---

## T09 — Dịch đầy đủ 9 locale và gate i18n

**Trạng thái / ưu tiên:** `todo` / P0 (cross-cutting).

**Yêu cầu và case tái hiện:**

- Mọi label/menu/tooltip/aria/status/error/notification mới phải có trong 9 locale: `vi`, `en`, `fr`, `de`, `hi`, `en-AU`, `ko`, `ja`, `zh`.
- Không hard-code tiếng Anh trong component/runtime cho chuỗi người dùng thấy.
- `en-AU` kế thừa `en` nhưng override chính tả (colour, centre); key mới phải có trong dictionary `en-AU` nếu là key chính.
- Nếu thêm chuỗi ở `account.ts`/`library.ts`, cập nhật cả 9 dictionary tương ứng và test riêng.

**Hiện trạng có bằng chứng:**

- `src/i18n/index.ts` có đúng 9 locale; `index.test.ts` kiểm key parity với `en`.
- Các key hiện có cho Properties/menu/progress chưa bao phủ Resize, text format, checkpoint/resume, panel width.
- Runtime Three có nhiều chuỗi tiếng Anh hard-code (ví dụ “Change MTEXT width”, “Text edit actions”); phạm vi task này là chuỗi UI mới của T01–T08, không dịch toàn bộ legacy runtime trong một lần.

**Đề xuất nhóm key:**

| Nhóm | Key mẫu |
|---|---|
| Resize | `menu.resizeText`, `menu.resizeTextActive`, `menu.resizeTextUnavailable`, `textResize.title`, `textResize.hint`, `textResize.exit` |
| Text properties | `properties.justify`, `properties.justifyTopLeft`…`properties.justifyBottomRight`, `properties.lineSpacingFactor`, `properties.lineSpacingDistance`, `properties.definedWidth`, `properties.definedHeight`, `properties.unsupportedTextProperty`, `properties.textFormatUnsupported` |
| Contents | `properties.contents`, `properties.nativeSource`, `properties.contentsReadOnly`, `properties.contentsApplied` |
| Panels | `panel.resize`, `panel.resetWidth`, `panel.width` |
| Progress | `progress.reading`, `progress.parsing`, `progress.compiling`, `progress.writing`, `progress.publishing`, `progress.resuming`, `progress.percent`, `progress.resumable` |
| Notification | `notification.conversionComplete`, `notification.conversionFailed`, `notification.conversionResumed`, `notification.conversionInterrupted` |
| Errors | `error.CHECKPOINT_INVALID`, `error.RESUME_EXHAUSTED`, `error.TEXT_FORMAT_UNSUPPORTED`, `error.TEXT_RESIZE_UNSUPPORTED` |

Tên key cuối cùng do implementer chốt; điều kiện là không dùng raw CAD control làm label và không lặp key giữa các nhóm.

**Các bước dự kiến:**

1. Liệt kê toàn bộ chuỗi mới của T01–T08 trước khi merge; thêm vào `en` làm nguồn.
2. Dịch sang 8 locale còn lại; giữ thuật ngữ CAD thống nhất (Justify, Attachment, Text height, Checkpoint/Resume). Không dịch tên format/code.
3. `en-AU` override các khác biệt chính tả; không copy toàn bộ `en` nếu cơ chế kế thừa đã có.
4. Runtime Three: nếu chuỗi mới nằm trong `public/Three`, truyền label đã dịch từ React/editor options hoặc thêm dictionary runtime; không hard-code tiếng Anh mới. Không dịch toàn bộ legacy ngoài scope.
5. Test: `src/i18n/index.test.ts` parity; `account.test.ts`/`library.test.ts` nếu có key mới; grep chuỗi mới trong component; Playwright đổi locale và kiểm menu/Properties/notification.
6. Kiểm accessibility: aria-label/title dùng cùng key; số nhiều `{{count}}` đúng cho các ngôn ngữ.

**Acceptance / evidence:**

- Tất cả dictionary có đúng key set; `npm test` i18n pass.
- Không còn chuỗi tiếng Anh hard-code trong UI mới (grep/ESLint rule nếu có).
- 9 locale hiển thị menu Resize, Properties text, panel handle, progress/notification không tràn/không fallback key.
- `en-AU` dùng colour/centre đúng; không có key `undefined`.
- Có screenshot hoặc Playwright locale smoke cho ít nhất vi + en + ja/zh (đại diện Latin, CJK) và một RTL? (hiện không có RTL; không cần).

**Dependency / giới hạn / bước tiếp theo:**

- Là gate cuối của mỗi task, không phải task làm một lần sau cùng; mỗi PR nhỏ phải thêm key ngay.
- Không dịch log kỹ thuật/worker.log hoặc raw CAD control; chỉ chuỗi người dùng thấy.
- Nếu chuỗi runtime Three không thể truyền từ React trong scope, ghi limitation và tạo dictionary runtime riêng; không để tiếng Anh mới.

---

## Thứ tự và điểm bắt đầu

1. **Fixture**: lưu file/version/handle/ROI cho text nhiều run, text raw `{\f...}`, native TEXT/MTEXT; ghi ảnh trước/sau.
2. **T07** (converter displayText) → **T03** (selection) → **T04** (justify invariant).
3. **T02** (schema/UI) → **T05** (apply sync) → **T01** (resize action).
4. **T06** (panel) + **T09** (locale gate).
5. **T08** theo [plan riêng](03-large-file-resumable-conversion.md), không trộn vào đợt text.

Khi implement, mỗi task phải cập nhật `IMPLEMENTATION_STATUS.md`/backlog và tạo finish report; plan này không tự đóng task nào.
