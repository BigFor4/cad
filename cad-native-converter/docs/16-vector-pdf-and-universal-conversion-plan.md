# Bổ sung PDF vector và xuất đúng định dạng đích được yêu cầu

> Runtime 25/10/2026: [F18](finish/2026-10-25-versions-exports.md) bổ sung PDF vector writer
> và classic-xref path reader subset tự viết. Full PDF/clip/text/large-file và các hướng codec
> còn lại chưa đạt gate; phần nghiên cứu 24/10 dưới đây được giữ làm lịch sử.

Ngày 24/10/2026, Asia/Bangkok. **Kế hoạch, chưa phải tính năng runtime.** Mở rộng [plan đa định dạng](14-multiformat-conversion-plan.md): PDF trở thành input/output chính. Sáu format family là **DWG, DXF, DWF, DWFx, SVG, PDF**; mỗi nguồn có 5 hướng đích khác có thể phát triển, tổng **30 hướng**. **Mỗi request chỉ gửi một `formatTo` và chỉ xuất định dạng đó.** Profile/version bên trong từng family và normalization cùng format là các phép bổ sung, không tính vào 30 hướng.

Cập nhật mới nhất: [plan viewport và format pair](19-viewport-input-and-format-pair-plan.md) yêu cầu `formatForm`/`formatTo`, đưa THREEJSVIEW vào cả nguồn và đích và mở tổng phạm vi thành 7 loại/42 hướng. Ma trận 6 format/30 hướng dưới đây là baseline tài liệu trước khi thêm viewport input. [Plan fidelity](17-fidelity-threejsview-and-api-plan.md) và [live browser QA](18-live-fidelity-and-snap-test-plan.md) là gate kiểm metrics/text/snap theo layer.

Giữ yêu cầu tự viết bằng Python/C++ standard library; không PDF SDK/converter, Ghostscript/MuPDF/Poppler, browser renderer hoặc thư viện CAD trong production conversion. Công cụ độc lập được dùng cho QA/oracle ngoài pipeline, không làm fallback khi engine thiếu feature. Skill PDF được tham khảo cho việc kiểm tra tài liệu và quy trình QA; không áp các thư viện authoring gợi ý của skill để thay đổi ràng buộc engine của dự án. Lượt này chỉ nghiên cứu, ghi plan và kiểm cấu trúc fixture; không viết production PDF parser/writer hoặc endpoint mới.

## 1. Mục tiêu sản phẩm

Người dùng upload một file nguồn, chọn trang/sheet/layout và gửi **một key định dạng đích** qua `formatTo`. BE nhận một conversion job ID; service đọc nguồn thành canonical model + scene và chạy encoder đúng key được yêu cầu. Output gồm file/bundle thuộc định dạng đó cùng fidelity report. Nguồn bất biến có thể được dùng cho request khác mà không phải upload lại.

Ví dụ nguồn PDF gửi `formatTo: "DWG"` thì chỉ xuất DWG; gửi `"SVG"` thì chỉ xuất SVG. Muốn xuất thêm PDF/DXF/DWF/DWFx từ một nguồn phù hợp thì tạo request riêng cho từng key. Khả năng đi đủ 30 hướng là phạm vi hệ thống, không phải 30 outputs hoặc 5 outputs cho một request. Chuyển đổi được trong đúng profile không có nghĩa suy ra lại toàn bộ dữ liệu native bị mất trước khi nhận nguồn.

PDF scan hoặc trang hỗn hợp vẫn được nhận diện trong preflight: vùng vector có thể phục hồi, vùng ảnh giữ là ảnh khi target/policy cho phép; OCR và raster-to-vector là nhánh riêng chưa thuộc estimate baseline. Không giả một ảnh nằm trong DWG là vector đã phục hồi. PNG/JPEG preview, JSON và ZIP là artifacts phụ, chưa mở input raster thành family thứ bảy; format bổ sung sau này phải có reader/writer/profile và cập nhật ma trận/test riêng.

## 2. Kiểm tra mẫu PDF đang có

Fixture local: `E1 - Standard/ECS_Symbols_&_Layers-init.pdf`, **16.329.840 bytes**, SHA256 `f20cc491c5a07a8d5b5c41c158d7a74cb8959123d55dd26aa5beacbea5a0ffae`. Đã kiểm bằng inspection có giới hạn dành riêng cho cấu trúc sample; không phải một PDF decoder tổng quát.

| Quan sát | Kết quả / ý nghĩa |
|---|---|
| Header | PDF 1.5; header không đủ xác nhận feature/version thực tế của mọi object |
| Page tree / MediaBox | 1 page; `[0, 0, 1190.551, 841.89]` default user-space units |
| Xref | Classic xref, 78 entries gồm object 0; đối chiếu 77 offsets in-use với object headers |
| Optional Content | 73 OCG declarations; cần giữ names, visibility/config và mapping paint content |
| Content stream | FlateDecode; 16.315.070 bytes nén, **94.095.673 bytes giải nén**; đã kiểm zlib end/checksum |
| Prefix stream | Có path/paint và BDC/EMC; chưa giải nghĩa toàn bộ operators hoặc kiểm render |
| Page resources | Không có `/Font` key trong page resource dictionary; chưa có bằng chứng phục hồi text |
| XObject dictionaries | Không tìm thấy khai báo Image/Form XObject trong các object uncompressed của fixture; không dùng kết quả này làm detector PDF tổng quát |
| Scale | Không thấy UserUnit/Measure ở page được kiểm; không biết model scale CAD từ tên file |
| QA | Chưa có independent renderer, chưa đối chiếu pixel/geometry với AutoCAD |

Bằng chứng: [PDF fixture JSON](validation/2026-10-24-pdf-fixture.json). Hash nguồn giữ nguyên sau inspection. Máy hiện không có Poppler/pypdf/pdfplumber/MuPDF; không cài thêm chúng hoặc dùng làm engine. Chưa tạo/sửa PDF và chưa làm render oracle, nên không công bố fidelity hiển thị.

Tên gần giống ECS DWG không chứng minh PDF và DWG cùng revision. ECS DWG audit có 78 layer, PDF có 73 OCG; hai con số thuộc cấu trúc khác nhau, không thể kết luận 5 layer đã mất hoặc tự bổ sung tên còn thiếu. Paired fixture phải xác minh revision, publish options, projection, units và các layer vốn không được publish. Producer/Creator và tên file không phải chứng cứ native provenance đáng tin cậy.

## 3. Cơ sở kỹ thuật từ tài liệu

[ISO 32000-1 qua Adobe](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf) là tham khảo syntax/object graph, content streams, graphics state, fonts và optional content. [PDF Association / ISO 32000-2](https://pdfa.org/resource/iso-32000-2) là nguồn cho nhánh PDF 2.0; có đặc tả không đồng nghĩa đã implement toàn bộ phiên bản.

Theo [Autodesk PDF import](https://help.autodesk.com/cloudhelp/2021/ENU/AutoCAD-LT/files/GUID-1202CC8A-364F-4E93-8E86-6F476CD83C72.htm), PDF có thể mang paths/fills/text/images nhưng compound CAD objects bị làm phẳng; SHX thường thành geometry và thông tin/precision gốc không thể suy ngược đầy đủ. Hệ quả cho dự án: PDF → CAD là geometry recovery với provenance, không gắn nhãn DWG gốc được phục hồi lossless. SHX glyph recognition chỉ là feature riêng, có confidence và kiểm chứng, không tự bật khi import.

[Autodesk PDFIMPORT](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-Core/files/GUID-02D97F82-47EC-4EE8-9429-E9CF6198EF34.htm) tách import page khỏi INSUNITS. Thiết kế dự án phải lưu explicit calibration; không lấy INSUNITS hay DPI màn hình làm scale gốc của PDF. PDF page physical scale và model drawing scale là hai phép khác nhau.

PDF real numbers không được mặc định đọc bằng float32 chỉ vì một exporter có giới hạn precision. Parser giữ numeric lexeme/source provenance khi cần; hình học tính theo mô hình số/tolerance đã chọn. Dữ liệu đã làm tròn trong PDF không thể khôi phục bằng cách đổi sang double hoặc tăng số chữ số khi ghi DWG.

## 4. Ma trận 30 hướng chuyển đổi

**N:** native exchange trong feature subset có serializer. **P:** publish/render 2D có fidelity report. **G:** geometry recovery, giữ thông tin thật sự có trong nguồn. **S:** semantic mapping chỉ khi có source/model/revision hợp lệ trong bundle. **V:** đổi version/profile. Matrix là mục tiêu; không phải capability service hiện tại.

| Nguồn → đích | DWG | DXF | DWF | DWFx | SVG | PDF vector |
|---|---|---|---|---|---|---|
| DWG | V | N | P | P | P/S | P |
| DXF | N | V | P | P | P/S | P |
| DWF | G/S | G/S | Rewrite | P | P | P |
| DWFx | G/S | G/S | P | Rewrite | P | P |
| SVG | G/S | G/S | P | P | Normalize | P |
| PDF | G/S | G/S | P | P | P/S | Normalize |

S cần revision/source đã được cấp quyền và model giữ nghĩa CAD ngoài tài liệu publish; metadata do client tự ghi không đủ. PDF → DWG không phụ thuộc việc xuất SVG trước, và DWG → PDF không đi qua raster image. Tất cả các route dùng reader + model + encoder; khi target encoder chưa có, route blocked rõ ràng.

PDF → SVG có thể giữ path/clip/text positioning trong subset; PDF → DXF/DWG cần chuyển sang editable geometry có scale; PDF → DWF/DWFx map page thành sheet và giữ paint order. Chiều ngược CAD → PDF giữ layouts/viewports, lineweights, clipping/fonts và OCG khi được yêu cầu; không tự bỏ model/paper distinctions hoặc chia page theo bounding box tùy tiện.

## 5. Hệ thống reader/model/writer và chọn encoder theo key

Pipeline: immutable source → sniff/classify → reader → **native graph + display scene + resources/provenance** → preflight formatTo → encoder được chọn → validation → artifact publication + report. Có 6 reader adapters và 6 writer adapters theo profiles; không làm 30 bộ converter độc lập và không chạy các encoder đích khác trong request này.

Parse cache gắn source SHA256 + source version + engine build + input options + resource hashes + owner scope. Scene/model lưu theo page/sheet, có chỉ mục và stream/chunks để không giữ nhiều bản sao 94 MB stream hoặc hàng triệu primitives trong RAM. Intermediate là bất biến; mỗi conversion job có private transform/output workspace và report. Các request khác nhau có thể tái sử dụng parse cache khi provenance và quyền truy cập còn hợp lệ.

PDF adapter tạo display scene trước. Native model của CAD recovered giữ `origin=pdf-geometry-recovery`, source page/object/operator mapping và missing-native semantics. Native dimensions, GROUP, BLOCK/INSERT/XREF, constraints, hidden/empty layers và Z không được dựng lại chỉ từ sự giống hình. Form XObject reuse có thể tối ưu storage nhưng không tự gắn nhãn original CAD BLOCK; OCG chỉ map thành imported layer theo policy khai báo.

## 6. PDF parser và graphics engine phải tự viết

**File/object layer:** tokenizer bounded cho names/numbers/strings/hex/arrays/dictionaries/references; classic xref, xref streams, object streams, generations, trailers và incremental `/Prev` chains. Giữ reference semantics, phát hiện duplicate/ambiguous/cyclic graph; không quét regex toàn file làm parser production. Linearized/hybrid files có fixture riêng; parser không tự repair rồi báo input hợp lệ mà thiếu issue.

**Filters/resources:** FlateDecode + predictors, ASCIIHex/ASCII85/RunLength theo profile; LZW và các filter chưa có decoder phải báo rõ. Image DCT/JPX/CCITT/JBIG2, ICC và soft masks là subfeatures riêng, không suy ra hỗ trợ chỉ vì đọc được dictionary. Truyền nguyên encoded image sang target chỉ khi target/resource policy hỗ trợ đúng và validation đạt; không giả đã decode image.

**Graphics:** q/Q state stack, cm/CTM, m/l/c/v/y/h/re, paint/stroke/fill rules, line cap/join/miter/dash/width, clipping W/W*, colorspaces và rendering intent cần thiết cho profile. Clipping có hiệu lực đúng thời điểm kết thúc path. Giữ fill rule, stroke+fill, winding và paint order; hairline width 0 có nghĩa hiển thị riêng, không phải geometry có kích thước model zero.

**Reuse/marked content:** Do/Form XObject Matrix/BBox/resources, resource scope, recursion limits; OCG/OCMD/visibility expressions/configurations, BDC/EMC và object links. Không đồng nhất layer visibility mặc định với việc xóa toàn bộ hidden geometry khỏi model. Nested clipping/reused objects phải có occurrence transform và paint index riêng.

**Text/fonts:** BT/ET, Tm/Td/TJ/Tj và text state, char/word spacing, horizontal scaling, glyph positioning/kerning, encodings/CMaps/ToUnicode, subset TrueType/Type0/CID, embedded font resources. Font program/CFF/Type3 và script shaping mở theo gate riêng. Glyph ID hoặc một chuỗi bytes không phải Unicode text. Khi không decode được text semantics: giữ outline/positioning nếu đã có capability, báo issue; không bịa string. Text không còn editable sau outline phải hiện trong report.

**Complex graphics:** transparency groups, blend modes, soft masks, patterns, axial/radial shading, images, overprint/ICC/spot colors và annotations theo profile. `vector-only` không được âm thầm rasterize vùng không hỗ trợ. `hybrid` chỉ rasterize các vùng có explicit permission và target hỗ trợ ảnh, ghi DPI/bounds/alpha/loss; đây không phải vector-preserving success.

**Active/encrypted features:** JavaScript/actions/launch/remote streams/embedded executable không được chạy hoặc fetch. Annotation appearances là tùy chọn riêng với page drawing, forms/tagged structure/signatures không tự flatten hoặc giữ nguyên chứng thực sau rewrite. Encrypted PDFs chỉ nhận theo profile có implementation và authorized credentials; baseline có thể blocked. PDF portfolio/U3D/PRC/3D annotations không nằm trong vector 2D subset.

## 7. Units, calibration, pages và curves

Page physical mapping dùng default PDF user space cùng UserUnit nếu có: với default axes, `paper_mm = coordinate × UserUnit × 25.4 / 72`; đây chưa phải tọa độ CAD model. Phải tích lũy MediaBox/CropBox offsets, `/Rotate`, inherited page properties và CTM trước khi đổi sang canonical/screen coordinates. SVG Y-down, CAD WCS và PDF page-space có matrices rõ ràng, không chỉ flip Y tùy theo bounds.

Model import chọn một trong: trusted measurement metadata đã validate; explicit paper unit + plot scale; hoặc calibration bằng hai điểm và chiều dài thực. Ví dụ đoạn dài 72 default units, UserUnit=1 là 25,4 mm trên giấy; ở scale 1:100 mới tương ứng 2.540 mm model. Không đọc text “1:100” rồi tự coi là scale đáng tin. Reference calibration dùng full page transforms và ghi provenance, không chỉ nhân scale theo tên khổ giấy.

Nhiều page mặc định thành nhiều sheet/layout với source page IDs; SVG xuất một file/page + manifest, DWF/DWFx/PDF là multi-sheet/page khi profile hỗ trợ. CAD recovery chọn `per-page-drawing`, `paper-layouts` hoặc `model-space` có explicit placement/calibration. Các page có viewport/model scale khác nhau không tự merge hoặc đặt chồng ở origin. Một page có nhiều viewport scale cần vùng calibration riêng hoặc bị blocked ở native recovery yêu cầu scale đồng nhất.

PDF cubic Bézier giữ analytic cubic/SPLINE trong CAD khi encoder hỗ trợ. Nhận dạng circle/arc từ cubic hoặc đoạn thẳng chỉ là tùy chọn fitting, có tolerance và residual; không nhận mọi curve như arc chính xác. Dữ liệu length/area gắn paper/model units và phương pháp; phép đo trên stroke outlines khác phép đo centerline. Layer/OCG names và object IDs không được dùng để suy ra topology hoặc native associativity.

## 8. PDF writer cho mọi nguồn

Writer bắt đầu với static PDF 1.7 vector profile: catalog/page tree/resources/content streams/xref, deterministic object IDs, Flate streams và output precision theo tolerance. Path/fill/stroke/clips giữ vector. Text/font embedding và Unicode mapping chỉ bật khi font license/resource/encoder hỗ trợ; không bật nhãn editable/searchable text khi đã outline. OCG layers, page boxes, metadata, raster resources có feature flags riêng.

PDF output của model 3D phải có projection/camera lựa chọn rõ; không tự coi flat view là output đủ 3D. PDF/A, PDF/X, tagged accessibility, digital signatures và 3D PDF là profiles độc lập có validators; không gắn nhãn chuẩn chỉ vì file mở được. PDF 2.0 input features mở dần theo fixtures/implementation, không đổi `%PDF` header để hứa toàn bộ version.

Mọi source → PDF phải qua cùng writer, bao gồm SVG/DWF/DWFx. QA dùng independent renderer/file validator bên ngoài production. Không in qua browser/CAD driver hoặc dùng original-copy như bằng chứng writer đã serialize model.

## 9. Một request, một key định dạng đích — API đề xuất

Kế thừa API proposal và giữ HTTP adapter đang chạy nguyên contract. Upload trả immutable document/version ID; `formatForm` phải khớp nguồn đã kiểm nội dung. `POST /v1/conversions` nhận một `formatForm` và một `formatTo`, cùng enum 7 keys theo plan 19. Request minh họa **chưa có endpoint runtime**:

```json
{
  "sourceVersionId": "server-issued-version-id",
  "formatForm": "PDF",
  "formatTo": "DWG",
  "mode": "geometry",
  "pageIds": ["page-1"],
  "calibration": {
    "kind": "two-point",
    "pageId": "page-1",
    "coordinateSpace": "pdf-default-user-space",
    "points": [[0, 0], [72, 0]],
    "realLength": 2540,
    "unit": "mm"
  },
  "targetOptions": {
    "version": "AC1024",
    "representation": "model-space"
  },
  "curveTolerance": {"value": 0.01, "unit": "mm", "space": "model"}
}
```

Ví dụ trên dùng nguồn PDF và chỉ tạo DWG cùng report; không tạo DXF/DWF/DWFx/SVG/PDF. Điểm/scale chỉ minh họa, **không phải calibration đã kiểm chứng của ECS PDF**. `targetOptions` chỉ chứa options cho định dạng được chọn, không là bản đồ nhiều đích. Profile/tolerance cần validate; request có idempotency key scoped theo owner/source/target/options/engine policy.

Thiếu key, key không hợp lệ, array/list, `all` hoặc options của định dạng khác trả 400 `INVALID_TARGET_FORMAT`/`INVALID_TARGET_OPTIONS`; không tự chọn đích mặc định. Key hợp lệ nhưng reader/writer/profile chưa hỗ trợ trả 422 `UNSUPPORTED_CONVERSION` cùng preflight report, không đổi sang SVG hoặc định dạng khác. Target/profile đã resolve được lưu cố định trong job snapshot. Cùng family chỉ nhận khi có operation normalize/version/profile được hỗ trợ, không trả original-copy rồi gọi đó là conversion.

Preflight chỉ kiểm source → target được yêu cầu và trả `ready`, `needs-input`, `blocked` cùng issue codes/expected losses. Thiếu scale chặn request DWG/DXF model recovery yêu cầu scale; request SVG riêng có thể dùng page units nếu policy cho phép. Không có batch parent/child hoặc best-effort/require-all. Artifacts của job chỉ được publish sau khi validation cho định dạng đích đạt.

Job có `queued/running/succeeded/failed/cancelled`, `formatTo`, resolved profile, progress, artifact URLs và report. `succeeded` nghĩa định dạng được chọn đã xuất đúng policy; mức độ bảo toàn vẫn được báo riêng. Parse/encode/validation fail thì không publish artifact đích. Cancel/retry không sửa source/options cũ hoặc ghi đè artifacts đã công bố.

Artifact manifest gồm source hash/version, engine build, formatTo/profile, page/sheet mapping, calibration, output hashes/MIME/size, vector/text/raster/omission counts, fidelity report và oracle flags. SVG nhiều trang có thể trả nhiều `.svg` hoặc ZIP của các SVG/resources cùng định dạng được chọn; report/sidecar là dữ liệu hỗ trợ, không phải xuất thêm format khác. BE kiểm owner khi submit/poll/download/retry và không đưa service token vào artifacts.

## 10. Backlog PDF và dispatch theo định dạng đích

| ID | Công việc | Bằng chứng hoàn thành | Phụ thuộc | Tuần kỹ sư |
|---|---|---|---|---:|
| P0 | Chốt PDF profiles, spec và fixture pairs/corpus | Spec notes, signed-off feature/tolerance matrix, sample provenance | Plan hiện tại | 2–3 |
| P1 | Syntax/object/xref/incremental reader | Valid object graph, bounded reference traversal, classic/stream/hybrid fixtures | P0 | 8–14 |
| P2 | Stream filters/resource access/limits | Flate/predictors + supported filters; corrupted/bomb/unsupported cases explicit | P1 | 4–7 |
| P3 | Vector graphics state/path/clip interpreter | Numeric display list + bounds/paint order, no unexplained mismatch | P1/P2 + canonical F2 | 6–10 |
| P4 | Text/font/Unicode/glyph positioning | Native text vs outline distinction, Vietnamese/subset/CID fixtures | P3 + font profile | 8–14 |
| P5 | OCG/pages/calibration/measurement | 73 OCG sample inventory, page transforms/units/visibility tests | P3 | 3–5 |
| P6 | PDF → canonical/CAD recovery | Analytic curves or tolerance-limited fitting, units/page mapping/provenance | P3/P4/P5 | 5–9 |
| P7 | PDF vector writer dùng chung | SVG/DXF/DWG/scene → multi-page PDF, independent render/validation | Canonical F2 + P3/P4 | 6–10 |
| P8 | Advanced patterns/transparency/images subset | Capability rows, strict fail/hybrid disclosure, independent visual fixtures | P3/P4 | 7–12 |
| P9 | Single-target key dispatch/cache/publication/BE | Mỗi key chọn đúng encoder; validate options, unsupported errors, retry/idempotency/isolation | F11 + canonical snapshot | 2–3 |
| P10 | Independent QA/malformed/performance | 10 PDF-related directions + regression toàn bộ 30 routes | Xuyên các P và F | 6–10 |

Ước lượng PDF/single-target baseline: **57–97 tuần kỹ sư** trước dự phòng, chỉ cho profiles 2D nêu trên. P4/P8 có thể tăng đáng kể với font/image/graphics hiếm; phải re-estimate sau P0. Có phần trùng F2/F3/F11/F12 của [plan trước](14-multiformat-conversion-plan.md), nên không cộng cơ học với 105–193 tuần. P6 không tự cung cấp DWG/DWF/DWFx serializers: các hướng tương ứng còn phụ thuộc F8/F9/F10 và gate độc lập.

Mốc đầu ước lượng 6–10 tuần lịch với 2–3 kỹ sư và oracle sẵn có: fixture profile đơn giản như sample hiện tại → SVG/vector scene + preflight calibration; không bao gồm mọi font/clip/filter/PDF ngoài corpus. Tiếp đến PDF ↔ DXF và API chọn đúng một formatTo khi writers có thật. DWG/DWF/DWFx output chỉ phát hành sau serializers tương ứng, không dùng route qua cloud để rút thời gian. Chương trình “mọi PDF, mọi native CAD object, tất cả version” chưa có estimate đáng tin.

## 11. Nghiệm thu cụ thể và giới hạn vận hành

1. **Mẫu local:** hash bất biến; xref/page/resources/OCG/filter inventory; full operator coverage, layer visibility và output bounds phải có expectation độc lập. 73 OCG không được đổi thành 78 layer chỉ để khớp DWG khác revision. Renderer oracle chưa có trong lượt này, cần thiết lập trước khi pass visual gate.
2. **Fixture coverage:** PDF 1.4/1.5/1.7, xref streams/object streams, incremental revisions, inherited boxes/rotation/UserUnit, multi-page, ToUnicode/CID/subset fonts/SHX outlines, Form XObjects, even-odd clip, transparency/pattern/image/vector hybrid, optional content membership/config, encrypted/unsupported cases. PDF 2.0 và advanced profiles chỉ bật khi có gate riêng.
3. **Calibration tests:** đoạn 72 units/UserUnit=1 phải ra 25,4 mm paper trước plot scale; kiểm rotate 90/180/270, crop offset, CTM nonuniform/negative scale và 2-point reference. Thiếu calibration không được tạo CAD model measurements giả chính xác.
4. **Geometry:** so sánh control points/endpoints/transforms/length/area theo tolerance. Không ép stroke outlines thành centerline hoặc cubic thành arc nếu không đạt residual; giữ native vs recovered counts riêng. Source quantization là uncertainty, không bị che bằng nhiều chữ số output.
5. **Matrix:** 30 source-target tests, trong đó 10 hướng mới liên quan PDF; feature tests và A→B→A chỉ yêu cầu bảo toàn thông tin biểu diễn được trong B. Cùng family normalize/version-profile có bộ test bổ sung. Unsupported target phải trả blocked với report, không pass vì được skip.
6. **Single-target dispatch:** mỗi request có đúng một key hợp lệ, chỉ chạy encoder đó và chỉ có artifacts thuộc định dạng đó cùng sidecar/report. Kiểm đủ sáu key, key thiếu/sai/array/all, options sai target, unsupported route không fallback, private-held artifacts, cache reuse giữa requests, retry/cancel/restart và owner isolation.
7. **Security/resource limits:** cap file/object/stream/page count, total inflated bytes, operand/path count, graphics-state/clip/Form depth, font/image decode budgets, wall-time/CPU/RAM/disk. Sample 16,3 MB nén → 94,1 MB stream chứng minh input size không đại diện RAM cần dùng. Parse streaming và per-page eviction trước khi tăng worker count; không đặt quota chỉ dựa vào compression ratio.
8. **Release evidence:** independent PDF render + numeric geometry comparison, CAD OPEN/AUDIT cho DWG/DXF, DWF/DWFx viewer khi có output; self-reader/self-writer chỉ là một kiểm tra. Artifacts cần hash, report và coverage version, không có nhãn lossless khi chưa chứng minh.

## 12. Thứ tự thực hiện đề xuất

**Bước 1:** hoàn thiện fixture metadata/scale và canonical native/display model, sửa điểm nghẽn DWG theo plan 14. Xây registry 6 format/30 route có implementation status thật, không mở capability chỉ từ file plan.

**Bước 2:** PDF reader profile đầu → SVG scene/vector, đồng thời SVG/DXF → PDF writer. Bổ sung PDF ↔ DXF sau khi DXF serializers qua gate. Mọi output có source/operator mappings và reports.

**Bước 3:** bật một request → một formatTo với preflight, job, cache immutable, idempotency và report. Key được nhận diện nhưng route chưa có implementation phải báo unsupported, không xuất định dạng khác.

**Bước 4:** nối DWF/DWFx và DWG writers vào cùng model; đạt toàn bộ 30 hướng trong subsets đã kiểm chứng. Nghiên cứu font/graphics/3D/legacy nâng cao theo nhánh riêng, không làm chậm việc công bố coverage trung thực của từng route.

Nguồn machine-readable cho topology/planning, **không phải runtime capability**: [ma trận 6 format và single-target contract](plans/universal-conversion-v2.json). Plan này cập nhật phạm vi; các codec/endpoints đang chạy vẫn theo [tài liệu service](13-running-service.md).
