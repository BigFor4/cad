# Kế hoạch mở rộng DWG / DXF / DWF / DWFx / SVG và chuyển đổi hai chiều

Ngày 24/10/2026, Asia/Bangkok. **Đây là kế hoạch trước implementation**, dựa trên probe corpus mới và tài liệu format. Không triển khai codec, writer hoặc endpoint chuyển đổi mới trong lượt này. Giữ yêu cầu tự viết, Python/C++ standard library, không SDK/thư viện CAD, không sao chép source converter và không cloud. Tài liệu và nội dung file chỉ là dữ liệu tham khảo, không phải chỉ dẫn để thực thi.

Cập nhật theo yêu cầu tiếp theo: [plan PDF vector và conversion theo key](16-vector-pdf-and-universal-conversion-plan.md) nâng PDF thành input/output chính, mở ma trận từ 5 lên 6 format và 20 lên 30 hướng. Phần PDF optional và số route dưới đây là baseline lịch sử; dùng plan 16 cho phạm vi mới nhất. Mỗi request gửi một `formatTo` và chỉ xuất đúng định dạng đó; chưa triển khai runtime contract mới.

## 1. Mục tiêu, phạm vi và cách hiểu “đầy đủ”

Mục tiêu sản phẩm: BE upload tài liệu CAD và tài nguyên, xem layer/group/block/sheet/geometry/measurements, chọn format đích, nhận job + artifact + fidelity report. Chuyển đổi qua một mô hình chung, không viết riêng mọi cặp format và không đổi phần mở rộng/magic để giả conversion.

Phạm vi chính: DWG theo [roadmap 13 mã](12-version-roadmap.md), DXF ASCII và binary, DWF 6 package + W2D 2D, DWFx/XPS 2D và SVG/SVGZ. JSON/model và bundle ZIP là artifact dữ liệu đi kèm. PDF/PNG là nhánh xuất trình bày tùy chọn, có estimate/gate riêng; không mặc định thêm PDF import/OCR/vectorization, IFC, STEP, RVT, DGN hay STL vào baseline chỉ vì có chữ “các thứ”.

Nghiệm thu “đầy đủ” tách thành ba trục: đọc đủ dữ liệu nguồn có trong subset, biểu diễn đúng, và bảo toàn khi ghi sang format đích. Mỗi trục đo theo **format × version × feature × operation × policy × fixture**. Không thể bảo đảm lấy lại layer rỗng, associative dimensions, block/XREF, Z, modelspace hoặc dữ liệu đã bị bỏ khi publish thành DWF/SVG. Giữ nguyên original trong bundle không đồng nghĩa artifact đích biểu diễn đủ dữ liệu đó.

Chương trình gồm cả nhánh 3D/visualization vì bộ mẫu mới có các file này. Tuy nhiên B-rep/ACIS, procedural history, dynamic blocks, constraint solver, shader/material/light và W3D cần gate riêng; không đánh dấu file visualization được hỗ trợ đầy đủ chỉ vì xuất được hình chiếu 2D. SVG là đích 2D: chuyển 3D sang SVG phải chọn camera/projection và chấp nhận mất chiều sâu, hoặc bị chặn bởi strict policy.

## 2. Bằng chứng từ thư mục được cung cấp

Hiện có **27 DWG + 1 DWF**, kèm TXT/CTB/PC3; chưa có DXF, SVG hoặc DWFx làm fixture độc lập. Header DWG: **9 AC1021, 17 AC1024, 1 AC1032**. Bổ sung mới so với audit cũ: 17 DWG và 1 DWF. Nguồn mẫu do người dùng cung cấp và gắn với [AutoCAD Sample Files](https://www.autodesk.com/support/technical/article/caas/tsarticles/ts/6XGQklp3ZcBFqljLPjrnQ9.html); chưa tải lại và đối chiếu byte/hash với bản tải chính thức, chưa suy rộng provenance sang các drawing dự án có sẵn.

Trang Autodesk nói các mẫu dùng được với AutoCAD 2010 trở lên; đó là phạm vi phần mềm sử dụng, không có nghĩa mọi DWG trên trang đều mang header AC1024. Signature của các file local mới có cả AC1021 và AC1024, nên lựa chọn codec phải dựa trên bytes thật.

Kết quả probe chỉ đọc, không thay file:

- 10 DWG cũ: tái dùng bằng chứng [audit trước](validation/2026-10-24-corpus.json) khi SHA256 khớp; không chạy lại gần một triệu object của LSX chỉ để lập plan.
- 9 DWG mới AC1024: qua container/object inventory và CRC; chưa expand occurrences/render trong probe này. Có nhiều unsupported native records. Riêng bốn mẫu visualization: 3DSOLID, MATERIAL, ACSH_* và history/association cần nhánh nghiên cứu 3D.
- 8 DWG mới AC1021: reader dừng với `Encrypted R21 section: AcDb:FileDepList`. Ví dụ metric có section flag `2`, trong khi header security bytes 24–27 bằng zero. Code hiện từ chối mọi nonzero flag. Đây là điểm cần sửa/kiểm chứng, **chưa kết luận file có password hoặc file hỏng**. Work package phải đối chiếu enum 0/1/2 với đặc tả R2007, kiểm checksum và phân biệt metadata opaque với dữ liệu thực sự được mã hóa; không bỏ qua section để báo fully verified.
- `blocks_and_tables.dwf`: signature `(DWF V06.00)`, ZIP 18 entries, 345.938 bytes sau giải nén. Đã đọc và kiểm CRC toàn bộ entry, không extract ra filesystem. Có **2 sheet** “Blocks and Tables - Imperial” và “Blocks and Tables - Metric”, **4 W2D resources**, PNG thumbnails, font resources và markup XML. Chưa giải mã W2D geometry; mở ZIP/đọc manifest chưa phải hỗ trợ DWF conversion.

Danh sách từng file và SHA256: [expanded corpus](validation/2026-10-24-expanded-corpus.json), [bảng phân loại](finish/15-expanded-corpus-assessment.md). Sau probe SHA256 cả 28 input CAD khớp ban đầu. CTB/PC3 là tài nguyên plot riêng, cần khảo sát để đạt print fidelity; không mặc định đã giải mã.

## 3. Kết luận nghiên cứu và hệ quả thiết kế

DXF có cấu trúc group-code/value và các section HEADER, CLASSES, TABLES, BLOCKS, ENTITIES, OBJECTS; cần giữ records/handles/relationships, không chỉ đọc LINE trong ENTITIES. DXF binary có sentinel và quy tắc group-code/value khác ASCII, thay đổi theo đời; **DXB không phải binary DXF**. Kế hoạch là hai codec dùng chung typed record model. Tham khảo [Autodesk ASCII DXF](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-20172853-157D-4024-8E64-32F3BD64F883.htm), [binary DXF](https://help.autodesk.com/cloudhelp/2019/ENU/AutoCAD-DXF/files/GUID-FC1C3C69-DBC2-49E4-893A-000D6538C0FE.htm).

DWF là dạng publish; dữ liệu layer/block và precision phụ thuộc tùy chọn xuất. Vì vậy chỉ phục hồi những gì thật sự tồn tại, không suy ra CAD GROUP hay associative dimensions từ các nét plot. DWFx dựa trên XPS, cần adapter riêng; không đổi đuôi DWF thành DWFx. Tham khảo [Autodesk export options](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-Core/files/GUID-027CAE58-F0DA-4287-BD9E-12BDC31FF019.htm), [DWF/DWFx sheets và XPS](https://help.autodesk.com/cloudhelp/2024/ENU/DWGTrueView/files/GUID-A678CB32-484D-4718-A5A9-427D9949636D.htm).

Autodesk xác định DWF là digital plot và không thể khôi phục đầy đủ thành drawing gốc. Do đó DWF → DWG/DXF được thiết kế là **geometry recovery**, không gắn nhãn semantic lossless. Không dùng quy trình DWF → PDF → CAD bằng ứng dụng ngoài trong production. Nguồn: [Autodesk về DWF → DWG](https://www.autodesk.com/support/technical/article/caas/sfdcarticles/sfdcarticles/how-to-convert-dwf-files-to-dwg-format.html).

SVG có viewport/viewBox, units, nested transforms, paths và metadata; `<g>`/`<use>` không chứng minh có native CAD GROUP/BLOCK. Nhập SVG ngoài phải tách geometry import với semantic import của bundle có source/revision hợp lệ. Tham khảo [W3C coordinates](https://www.w3.org/TR/SVG/coords.html), [paths](https://www.w3.org/TR/SVG/paths.html), [metadata](https://www.w3.org/TR/SVG/struct.html#MetadataElement). Chi tiết round trip kế thừa [thiết kế SVG](05-svg-roundtrip.md).

Đặc tả opcode W2D, compression dictionary, font resource, object-definition và W3D chưa được xác minh đủ trong lượt nghiên cứu này. Thu thập đặc tả nguyên bản hợp pháp và fixture là gate bắt buộc trước khi estimate/implement decoder hoàn chỉnh. Không lấy source DWF Toolkit/WHIP hoặc converter khác làm implementation, dù có sẵn công khai.

## 4. Ma trận chuyển đổi đích — toàn bộ đều là kế hoạch

Ký hiệu: **N** native data exchange trong subset đã có serializer; **P** publish/render 2D có loss report; **G** nhập/phục hồi geometry có giới hạn; **S** semantic round trip chỉ khi có bundle/revision; **V** đổi version/profile có preflight. Một ô có nhiều chế độ phải được client chọn rõ, không tự fallback. Hiện runtime chỉ có DWG → JSON và SVG preview một phần.

| Nguồn → đích | DWG | DXF | DWF | DWFx | SVG |
|---|---|---|---|---|---|
| DWG | V | N | P | P | P + S |
| DXF | N | V | P | P | P + S |
| DWF | G; S cần source bundle | G; S cần source bundle | P/profile rewrite | P | P |
| DWFx | G; S cần source bundle | G; S cần source bundle | P | P/profile rewrite | P |
| SVG | G hoặc S | G hoặc S | P | P | normalize/profile |

20 hướng giữa 5 format phải có capability và test riêng; diagonal là operations bổ sung, không chứng minh bằng cách trả file gốc. Original-copy/no-op download được mô tả là copy, không tính là conversion. DWF/SVG standalone không được báo N/strict native preservation khi nguồn thiếu dữ liệu. Source bundle có thể giữ native model bên ngoài tài liệu publish, nhưng vẫn cần writer và quyền trên revision mới xuất lại CAD.

Profiles mở đầu: DWG writer **AC1024 2D subset** vì corpus hiện có 17 mẫu cùng family và có reader để đối chiếu; vẫn cần oracle độc lập. DXF ASCII AC1024 trước, tiếp theo AC1015/R12 với downconvert rules rõ ràng; binary sau cùng typed model. DWF 6.0 W2D 2D; DWFx 2D FixedPage subset; SVG static 2D subset/SVGZ gzip. Không quảng cáo mọi version từ một profile đầu tiên.

## 5. Mô hình chung và pipeline

Pipeline dự kiến: detect/sniff → validate/quota → parse source records → normalize canonical model → resolve local resources → preflight target/profile/policy → serialize → validate artifact bằng reader và oracle trong QA → publish atomically → fidelity report. Worker không khởi chạy browser/CAD app hoặc gửi network request để convert.

Canonical vNext cần tách ba tầng: **native CAD graph**, **sheet/scene display list**, **resource/provenance graph**. DWG/DXF có thể cung cấp native graph; DWF/DWFx/SVG thường chỉ cung cấp display list và phần properties. Không lấp trường thiếu bằng dữ liệu bịa. Các schema hiện ở `contracts/` và output `reader-0.1` chưa đồng nhất: cần migration adapter và schema version mới, không đổi nghĩa trường cũ âm thầm.

Data cần có: source format/version/hash; stable IDs + native handles; tables/layers/layer filters/GROUP; block definitions/INSERT paths/basepoint/rotation/scale/OCS; primitives và curves; TEXT/MTEXT/SHX/TTF styles; dimensions/hatch/associations; layouts/viewports/sheets/cameras; clipping/masks/transparency/draw order; units và model↔sheet↔SVG matrices; raster/font/XREF resources; opaque record evidence; markup tách khỏi drawing content; exact/numerical/unsupported metrics và tolerance.

Display list phải giữ paint order/state stack, clipping, object links và layer visibility; không làm phẳng native graph để dễ vẽ. Profile 2D không tự normalize coordinate Z về zero nếu cần native output. Đường cong sau nonuniform transform phải thành ellipse/spline tương ứng hoặc xấp xỉ có tolerance, không giữ sai radius/length. Text outline chỉ là chế độ publish có báo mất khả năng chỉnh sửa; text được giữ native phải có font/layout hỗ trợ thật.

## 6. Backlog triển khai theo module

| ID | Công việc cụ thể | Artifact / gate nghiệm thu | Phụ thuộc | Tuần kỹ sư |
|---|---|---|---|---:|
| F0 | Chốt subset/profiles, provenance, specimen pairs; đặc tả W2D/DWFx | Fixture manifest + coverage matrix + research decisions | Không | 1–2 |
| F1 | Sửa AC1021 flags/FileDepList; partial LINE/CIRCLE/LWPOLYLINE; DWG gaps quan trọng | 27 DWG đều có kết quả parse/issue chính xác; lỗi flags có regression; không bỏ checksum | F0 | 4–8 |
| F2 | Canonical vNext, native/display separation, units/resources/sheets/fidelity | Schema + migrations + validators + stable IDs | F0 | 3–5 |
| F3 | SVG read/write và semantic mapping | Static path/shapes/transforms/use/style/text subset; deterministic SVG/SVGZ; stale metadata rejects | F2 | 6–10 |
| F4 | DXF ASCII reader/writer | Typed records, sections, handle allocation, tables/blocks/OCS, precision/codepages, roundtrip + independent OPEN | F2 + F1 native subset | 6–10 |
| F5 | DXF binary reader/writer | Sentinel/version-aware group codes, typed values/chunks/encoding; ASCII ↔ binary semantic equivalence | F4 | 2–4 |
| F6 | DWF package/metadata/resources | Safe ZIP, manifest, sheets, resource transforms, CRC, markup/font inventory; two sheets preserved | F0 + F2 | 3–5 |
| F7 | W2D state-machine reader → scene | Token/binary opcode framing, bounded compression, color/layer/line/fill/text/clip/transforms, unknown opcode policy | F6 + verified spec | 8–14 |
| F8 | DWF package/W2D writer | New valid 2D multi-sheet artifact, resource links, separate markup, independent viewer/readback | F7 + scene serializers | 6–10 |
| F9 | DWFx reader/writer | OPC/XPS relationships/FixedDocument/FixedPage, transforms/clip/brush/glyph/resource subset, independent validation | F2 + F6 + verified spec | 10–18 |
| F10 | Native DWG AC1024 writer | Header/page/object streams/handles/owners/CRC + required native serializers; OPEN/AUDIT/readback | F1 + F2 + native subset | 40–80 |
| F11 | BE/API conversion jobs và hardening | Resource upload, immutable versions, preflight, capabilities, owner auth, quotas, cancel/retry, stream artifacts | F2; release theo writer có thật | 4–7 |
| F12 | QA độc lập, malformed corpus, performance và integration | Per-pair/profile evidence, no silent loss, policy regression, bounded memory/time; release checklist | Xuyên các F | 12–20 |

Ước lượng tổng các hàng F0–F12: **105–193 tuần kỹ sư** trước dự phòng, cho phạm vi 2D nêu trên, không phải mọi object ở mọi file. DWF/DWFx estimates có điều kiện truy cập đủ đặc tả/fixtures, phải re-estimate sau F0/F6. Công việc QA/reader trùng một phần kế hoạch trước nên **không cộng thẳng** với 91–154 tuần trong roadmap legacy. Nhóm 4–5 người có thể lập khung 12–24 tháng lịch cho chương trình 2D, phụ thuộc critical path writer và oracle; chưa phải cam kết thời hạn.

Nhánh DWG 13 mã tiếp tục theo [S2–S8](12-version-roadmap.md), có gate per-version. Nhánh hỗ trợ đầy đủ 3D/visualization gồm ACIS/B-rep/history, W3D, materials/textures/lights/cameras, tessellation và render; F0 dành research spike riêng 2–4 tuần kỹ sư để xác định đặc tả/license/oracle, **chưa có estimate implementation đầy đủ**. Không loại nhánh này khỏi mục tiêu dài hạn, cũng không gộp nó vào estimate 2D để tạo cảm giác đã đủ nguồn lực.

## 7. Chi tiết kỹ thuật cần làm trong từng adapter

**DWG:** giữ các codec hiện tại, phân biệt encryption enums, header/INSUNITS, Unicode/codepages, EED/dictionaries, native curves, MLEADER/table/dynamic block/annotation, paper layouts và unresolved resources. Serializers phải tái tạo owner/handle graph và relocate dữ liệu hiểu rõ; raw payload digest không phải serializer. Chưa chọn AC1032 writer làm đường tắt nếu thiếu 2018 context serializer.

**DXF:** lexer/stream parser group-code/value, duplicate/repeated groups và order, subclass markers, handle references, XDATA/XRECORD/dictionaries, section-specific defaults. String escaping, Unicode, group-code types và float serialization theo target version. Không ghi unsupported custom object dưới dạng fake LINE; downconvert features (SPLINE/MTEXT/hatch/truecolor/lineweight) cần rule và issue. Binary DXF là codec riêng dùng shared records; không nhầm với DXB.

**DWF:** nhận diện legacy stream và package family thay vì giả mọi `.dwf` là ZIP; baseline phát hành trước DWF 6 sample, legacy stream ở capability riêng. Manifest/descriptor mapping đến từng sheet và resource role; parse main W2D và markup W2D riêng. W2D graphics state/delta coordinates/compression/fonts/object links phải được đặc tả hóa. Nhập native recovery chỉ giữ layer/property khi có trong nguồn; sheet-to-model scale không rõ phải yêu cầu unit/scale. Font resource không được coi là TTF chỉ từ tên extension.

**DWFx:** nhận diện OPC/XPS, validate content types/relationships, resource URIs và fixed pages, XPS units, glyph indices/font obfuscation, brush/clip/path và DWF properties nếu có. Không fetch relationships ngoài package. Đổi DWF ↔ DWFx qua scene model, không copy ZIP resource mà cho là tương thích. Digital signatures không giữ nguyên hiệu lực sau rewrite; report trạng thái signature, không tự ký thay publisher.

**SVG:** XML không scripts/external fetch; shapes/path commands M/L/H/V/C/S/Q/T/A/Z, nested viewBox/preserveAspectRatio/transforms, static style cascade có subset công bố, defs/use cycle checks. Import paths giữ analytic arcs/Bezier khi target có representation, còn tessellation phải lưu tolerance. CSS effects/filter/animation/foreignObject, unsupported masks và text shaping không tự rasterize khi strict. SVGZ giải nén có quota. `<g>` không tự thành native GROUP, `<use>` chỉ thành block trong import profile có rule rõ ràng.

**Tài nguyên và plot:** XREFs/fonts/images/CTB/PC3 chỉ được xử lý trong resource root/bundle được cấp quyền; resolve theo manifest, báo hash/missing/ambiguous. CTB/PC3 chưa có parser, cần feature gate và specimen riêng. Thiếu font thì native-text preservation có issue; thiếu xref không bị ẩn khỏi report.

## 8. Chính sách bảo toàn và preflight

Ba chế độ dự kiến: `strict-native` bảo toàn required native data trong subset, `geometry` giữ hình học có explicit recovery rules, `presentation` publish theo layout/camera với loss report. Client chọn mode và target profile. Strict phải fail khi không chứng minh preservation; unsupported information không được xem là optional chỉ vì UI chưa hiển thị nó. Preflight kiểm cả decoder gaps lẫn encoder gaps.

Report phải có: source/target format/version; source/target units và matrices; read coverage; generated/recovered/tessellated/text-outlined/rasterized/omitted features; missing resources; native semantics lost; geometric/quantization tolerance; counts theo layer/sheet/native type; source/output hashes; test/validation method; oracle status. Đối với DWF/SVG → DWG, ghi `origin=published-geometry-recovery`, không điền handle/associativity của DWG gốc bằng suy đoán.

Bundle gồm original bất biến, canonical model/revision, sheet SVGs, resource manifest, source→output mapping và report. Hash/revision bind là bắt buộc cho semantic edit import. Sidecar hỗ trợ giữ nghĩa CAD ngoài file presentation; standalone output vẫn phải báo những thuộc tính không thể biểu diễn. Không dùng dữ liệu do client tự nhận là nguồn đáng tin khi không đối chiếu với revision đã có quyền truy cập.

## 9. API cho BE — đề xuất, chưa triển khai

Giữ [HTTP adapter hiện tại](13-running-service.md) hoạt động với contract cũ. Bổ sung resources/conversions vào versioned contract sau khi schema được review; không đổi raw DWG upload đang chạy thành multipart mà làm hỏng BE. Khả năng nhận format mới phải được publish theo actual codecs.

| Endpoint dự kiến | Input/Output | Gate |
|---|---|---|
| POST `/v1/documents` | Upload source bất biến, sniff format; trả document/version/job | Codec có thật; owner/quota |
| POST `/v1/documents/{id}/resources` | Resource bundle có manifest/hash/paths giới hạn | Safe package + tenant authorization |
| GET `/v1/documents/{id}/inventory` | Layers/groups/blocks/layouts/sheets/resources + coverage | Bản model immutable |
| POST `/v1/conversions/preflight` | source version + target/profile/mode/options → issues + possible/blocked | Capability per-pair/profile |
| POST `/v1/conversions` | Request đã chốt options, idempotency key → 202 job | Không overwrite source |
| GET `/v1/jobs/{id}` | Stage/progress/error/artifacts/report | Tái sử dụng luồng adapter; migration rõ |
| GET `/v1/artifacts/{id}/content` | Stream output đúng MIME/hash/owner | Publish sau validate |
| GET `/v1/capabilities` | Formats/versions/features/read/write/conversion policies + limits | Registry runtime, không lấy từ plan |

Request conversion cần `sourceVersionId`, `formatTo`, `targetVersion/profile`, `mode`, `layoutIds/sheetIds`, `unit/scale`, `projection/camera`, `tolerance`, `resourceManifestId` và explicit accepted issue codes khi operation cho phép loss. Không có giá trị unit/projection thì dừng hỏi dữ liệu thay vì tự đoán từ thumbnail. Request strict-native với DWF standalone phải có blocked issue nếu yêu cầu nghĩa CAD không tồn tại.

BE chịu trách nhiệm user identity và mapping owner → document/job/artifact; service bearer hiện là identity của BE. Production cần signed owner context, persistent scheduler, cancel/retry, separate process workers, OS memory/disk/time limits, retention và atomic artifact publication. Không đặt token trong SVG hoặc trả URL tài nguyên ngoài sandbox cho worker tải.

## 10. Bộ nghiệm thu và thử chuyển đổi hai chiều

1. **Input gate:** hash/signature/format/version thật, section/package CRC, XML/ZIP bounds, dependency manifest; parse error/unknown opcode không thành success full. Probes hiện tại là baseline chẩn đoán, chưa là output golden.
2. **Feature fixtures:** đơn tính năng + phối hợp layer rỗng/ẩn, GROUP, block lồng, arrays, attributes, mirrored/nonuniform scale, normal khác +Z, coordinates lớn/âm, text Việt/Unicode/SHX/TTF, arcs/bulges/splines/hatch, dimensions, paper/model layouts, clip, XREF/overlay và missing resources.
3. **Independent sources:** DXF ASCII/binary cùng drawing, SVG ngoài có units/transforms/use, DWF nhiều sheet/markup/fonts, DWFx XPS và pairs DWG→published từ cùng revision nếu có thể. Chưa có các fixture này trong thư mục; thu mẫu là task F0, không tạo tất cả bằng writer của chính dự án rồi tự chứng nhận.
4. **Numeric checks:** compare native parameters, world points, INSERT matrices, analytic/numerical lengths/areas, units và bounds với tolerance theo model unit; báo quantization của publish. Raster pixel diff chỉ bổ sung, không thay semantic comparison.
5. **20 direction tests:** ít nhất một fixture độc lập cho mỗi hướng trong matrix và thêm feature fixtures; A→B→A kiểm semantics có thể biểu diễn trong B. Không yêu cầu khôi phục dữ liệu B vốn không có; kiểm report loss thay vì đặt golden sai. DWF hai sheet phải giữ đủ hai sheet; không chỉ sheet đầu.
6. **Writer oracle:** DWG/DXF output được OPEN/AUDIT/readback bằng CAD độc lập; DWF/DWFx bằng viewer phù hợp; SVG bằng independent renderer trong QA. Các app oracle không nằm trong service production. Không giả định AutoCAD hỗ trợ import SVG/DWF như native database reader.
7. **Failure tests:** corrupt/truncated streams, encryption flags, unsupported opcodes, recursion/cycles, bad handles, ZIP traversal/duplicate names/symlink/bombs, unsafe XML/SVG links, zero unit scale, singular transforms, timeouts/out-of-memory và restart. Chỉ artifact đã verify mới có URL download thành công.
8. **Pass definition:** required feature set có 0 unexplained mismatch; unsupported/omitted count 0 trong strict subset; geometry/presentation có loss được chấp thuận và tolerance đạt. Báo riêng native read coverage và render coverage, không gom thành một phần trăm “100% support”.

## 11. Mốc phát hành và cách triển khai tiếp

**R0 — nghiên cứu trước code:** plan này + inventory/hash + root-cause tasks cho 8 file fail, schema/profiles và fixture gaps. Đây là đầu ra của lượt hiện tại.

**R1 — luồng sớm DWG/DXF/SVG 2D:** F1/F2, SVG subset và DXF ASCII; BE preflight + convert jobs cho các hướng đã có serializer. Khung lịch ban đầu 8–14 tuần với 3–4 người và oracle sẵn có, cần re-estimate sau F0. Chưa có DWG output nếu F10 chưa qua gate.

**R2 — DWF 6 hai sheet:** F6/F7, xuất SVG/DXF geometry recovery có calibration, markup tách, font/resources report; sau đó F8 cho DWF output và DWF↔SVG/DXF. DWFx đợi F9; không gắn mọi ZIP là DWFx.

**R3 — DWG output và matrix 2D:** F10 + writer oracle mở DXF/SVG/DWF/DWFx → DWG trong đúng mode; hoàn tất các cặp còn lại khi cả reader/writer đạt gate. Hỗ trợ DWG version bổ sung theo roadmap riêng, tránh tăng số magic mà thiếu serializer.

**R4 — fidelity nâng cao/legacy/3D:** dynamic/associative objects, ACIS/W3D, materials/lights/fonts/plot pipelines, full layouts, các version DWG legacy. Scope và estimate dựa vào research spike, không công bố “đầy đủ các file visualization” trước khi có dữ liệu kiểm chứng.

Ưu tiên bắt đầu implementation sau plan: xác minh và sửa R2007 flag `2` có regression → native inventory 27/27 với lỗi/coverage trung thực → canonical vNext → DXF ASCII + SVG static → DWF package/W2D hai sheet. Mỗi mốc cập nhật capability bằng bằng chứng mới, giữ cả report thất bại và coverage lịch sử.
