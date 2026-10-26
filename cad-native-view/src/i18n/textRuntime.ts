const keys = ['edit', 'save', 'cancel', 'actions', 'width', 'widthHelp', 'corner', 'midpoint', 'resizeWidth'] as const;
const values: Record<string, readonly string[]> = {
  en: ['Edit text', 'Save', 'Cancel', 'Text edit actions', 'Text box width', 'Paragraph width in drawing units', 'Text corner', 'Text midpoint', 'Resize text width'],
  vi: ['Sửa văn bản', 'Lưu', 'Hủy', 'Thao tác sửa văn bản', 'Chiều rộng khung chữ', 'Chiều rộng đoạn văn theo đơn vị bản vẽ', 'Góc khung chữ', 'Trung điểm khung chữ', 'Đổi chiều rộng chữ'],
  fr: ['Modifier le texte', 'Enregistrer', 'Annuler', 'Actions de modification du texte', 'Largeur du cadre de texte', 'Largeur du paragraphe en unités du dessin', 'Coin du texte', 'Milieu du texte', 'Redimensionner la largeur du texte'],
  de: ['Text bearbeiten', 'Speichern', 'Abbrechen', 'Textbearbeitung', 'Textfeldbreite', 'Absatzbreite in Zeichnungseinheiten', 'Textfeldecke', 'Textfeldmitte', 'Textbreite ändern'],
  hi: ['पाठ संपादित करें', 'सहेजें', 'रद्द करें', 'पाठ संपादन क्रियाएँ', 'पाठ बॉक्स की चौड़ाई', 'ड्रॉइंग इकाइयों में अनुच्छेद की चौड़ाई', 'पाठ का कोना', 'पाठ का मध्यबिंदु', 'पाठ की चौड़ाई बदलें'],
  'en-AU': ['Edit text', 'Save', 'Cancel', 'Text edit actions', 'Text box width', 'Paragraph width in drawing units', 'Text corner', 'Text midpoint', 'Resize text width'],
  ko: ['텍스트 편집', '저장', '취소', '텍스트 편집 작업', '텍스트 상자 너비', '도면 단위의 단락 너비', '텍스트 모서리', '텍스트 중간점', '텍스트 너비 조절'],
  ja: ['テキストを編集', '保存', 'キャンセル', 'テキスト編集操作', 'テキスト枠の幅', '図面単位での段落の幅', 'テキストの角', 'テキストの中点', 'テキストの幅を変更'],
  zh: ['编辑文字', '保存', '取消', '文字编辑操作', '文字框宽度', '以图纸单位表示的段落宽度', '文字框角点', '文字框中点', '调整文字宽度'],
};
export const textRuntimeTranslations = Object.fromEntries(Object.entries(values).map(([locale, texts]) => [locale,
  Object.fromEntries(keys.map((key, i) => [`textRuntime.${key}`, texts[i]])),
]));
const extraKeys = ['font','size','color','alignment','spacing','left','center','right','justify','formatting','drawingText','preview','help','bold','italic','underline','handwritten','selected'] as const;
const extra: Record<string, readonly string[]> = {
  en: ['Font','Size','Color','Alignment','Line spacing','Left','Center','Right','Justify','Text selection formatting','Drawing text','Text style preview','Select text to format · Ctrl+Enter save · Esc cancel','Bold','Italic','Underline','This font uses its original handwritten style','Selected text {{field}}'],
  vi: ['Phông chữ','Cỡ chữ','Màu','Căn lề','Giãn dòng','Trái','Giữa','Phải','Căn đều','Định dạng văn bản đã chọn','Văn bản bản vẽ','Xem trước kiểu chữ','Chọn chữ để định dạng · Ctrl+Enter lưu · Esc hủy','In đậm','In nghiêng','Gạch chân','Phông này dùng kiểu viết tay nguyên bản','Văn bản đã chọn: {{field}}'],
  fr: ['Police','Taille','Couleur','Alignement','Interligne','Gauche','Centre','Droite','Justifié','Mise en forme du texte sélectionné','Texte du dessin','Aperçu du style','Sélectionner le texte à formater · Ctrl+Entrée enregistrer · Échap annuler','Gras','Italique','Souligné','Cette police utilise son style manuscrit original','Texte sélectionné : {{field}}'],
  de: ['Schriftart','Größe','Farbe','Ausrichtung','Zeilenabstand','Links','Mitte','Rechts','Blocksatz','Formatierung der Textauswahl','Zeichnungstext','Schriftvorschau','Text zum Formatieren auswählen · Strg+Enter speichern · Esc abbrechen','Fett','Kursiv','Unterstrichen','Diese Schrift verwendet ihren ursprünglichen Handschriftstil','Ausgewählter Text: {{field}}'],
  hi: ['फ़ॉन्ट','आकार','रंग','संरेखण','पंक्ति अंतर','बाएँ','मध्य','दाएँ','समायोजित','चयनित पाठ का स्वरूप','ड्रॉइंग का पाठ','पाठ शैली का पूर्वावलोकन','स्वरूप के लिए पाठ चुनें · Ctrl+Enter सहेजें · Esc रद्द करें','मोटा','तिरछा','रेखांकित','यह फ़ॉन्ट अपनी मूल हस्तलिखित शैली का उपयोग करता है','चयनित पाठ: {{field}}'],
  'en-AU': ['Font','Size','Colour','Alignment','Line spacing','Left','Centre','Right','Justify','Text selection formatting','Drawing text','Text style preview','Select text to format · Ctrl+Enter save · Esc cancel','Bold','Italic','Underline','This font uses its original handwritten style','Selected text {{field}}'],
  ko: ['글꼴','크기','색상','정렬','줄 간격','왼쪽','가운데','오른쪽','양쪽 정렬','선택한 텍스트 서식','도면 텍스트','텍스트 스타일 미리보기','서식을 적용할 텍스트 선택 · Ctrl+Enter 저장 · Esc 취소','굵게','기울임꼴','밑줄','이 글꼴은 원래 손글씨 스타일을 사용합니다','선택한 텍스트: {{field}}'],
  ja: ['フォント','サイズ','色','配置','行間','左','中央','右','両端揃え','選択したテキストの書式','図面テキスト','文字スタイルのプレビュー','書式を設定する文字を選択 · Ctrl+Enter 保存 · Esc キャンセル','太字','斜体','下線','このフォントは元の手書きスタイルを使用します','選択したテキスト: {{field}}'],
  zh: ['字体','字号','颜色','对齐','行距','左对齐','居中','右对齐','两端对齐','所选文字格式','图纸文字','文字样式预览','选择文字以设置格式 · Ctrl+Enter 保存 · Esc 取消','粗体','斜体','下划线','此字体使用原始手写样式','所选文字：{{field}}'],
};
for (const [locale, texts] of Object.entries(extra)) Object.assign(textRuntimeTranslations[locale],Object.fromEntries(extraKeys.map((key,i)=>[`textRuntime.${key}`,texts[i]])));
const outlineErrors: Record<string,string> = {
  en:'Could not prepare text outlines. Try another font or retry.',
  vi:'Không tạo được nét chữ. Hãy thử phông khác hoặc thử lại.',
  fr:'Impossible de créer les contours du texte. Essayez une autre police ou réessayez.',
  de:'Textkonturen konnten nicht erstellt werden. Wählen Sie eine andere Schrift oder versuchen Sie es erneut.',
  hi:'पाठ की रूपरेखा नहीं बन सकी। दूसरा फ़ॉन्ट चुनें या फिर कोशिश करें।',
  'en-AU':'Could not prepare text outlines. Try another font or retry.',
  ko:'텍스트 윤곽선을 만들 수 없습니다. 다른 글꼴을 선택하거나 다시 시도하세요.',
  ja:'文字の輪郭を作成できません。別のフォントを選ぶか、もう一度お試しください。',
  zh:'无法创建文字轮廓。请尝试其他字体或重试。',
};
for(const [locale,message] of Object.entries(outlineErrors))textRuntimeTranslations[locale]['textRuntime.outlineError']=message;
