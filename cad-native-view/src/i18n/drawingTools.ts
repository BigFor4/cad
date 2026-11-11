// CAD modify / inquiry tools: EXTEND, FILLET, CHAMFER, BREAK, BREAKATPOINT, JOIN,
// LENGTHEN, ARRAYRECT, ARRAYPOLAR, DIVIDE, NGON, ANGLE, ID. Command help uses the
// commandGuide.* keys read by localizeCommandGuide; runtime prompts use modifyTool.*
// (public/Three/js/DrawingModifyTools.mjs). Command names stay as typed (EXTEND…).
const en = {
  'drawMenu.modify': 'Modify',
  'commandGuide.EXTEND.name': 'Extend',
  'commandGuide.EXTEND.syntax':
    'Run EXTEND, then click near the end of each line or polyline to extend.',
  'commandGuide.EXTEND.description':
    'Lengthen an open line or polyline to the next boundary edge beyond the picked end.',
  'commandGuide.FILLET.name': 'Fillet',
  'commandGuide.FILLET.syntax':
    'FILLET [radius] → first line → second line; type a radius at any time. Radius 0 makes a sharp corner.',
  'commandGuide.FILLET.description':
    'Trim or extend two lines to meet and round the corner with a tangent arc.',
  'commandGuide.CHAMFER.name': 'Chamfer',
  'commandGuide.CHAMFER.syntax': 'CHAMFER [distance[,distance]] → first line → second line.',
  'commandGuide.CHAMFER.description':
    'Trim or extend two lines and bevel the corner with a straight segment.',
  'commandGuide.BREAK.name': 'Break',
  'commandGuide.BREAK.syntax':
    'Click the object at the first break point, then the second point.',
  'commandGuide.BREAK.description':
    'Remove the part of a line, polyline, arc or circle between two points.',
  'commandGuide.BREAKATPOINT.name': 'Break at point',
  'commandGuide.BREAKATPOINT.syntax':
    'Click the point on a line, polyline, arc or circle where it is split.',
  'commandGuide.BREAKATPOINT.description': 'Split one object into two without removing any length.',
  'commandGuide.JOIN.name': 'Join',
  'commandGuide.JOIN.syntax': 'Select lines and polylines whose ends touch, then run JOIN.',
  'commandGuide.JOIN.description':
    'Combine connected linework into one polyline, closing it when the ends meet.',
  'commandGuide.LENGTHEN.name': 'Lengthen',
  'commandGuide.LENGTHEN.syntax':
    'LENGTHEN [delta] → click near the end to change; a negative delta shortens.',
  'commandGuide.LENGTHEN.description': 'Change the length of a line or polyline at the picked end.',
  'commandGuide.ARRAYRECT.name': 'Rectangular array',
  'commandGuide.ARRAYRECT.syntax':
    'Select objects, then ARRAYRECT rows,columns,row spacing,column spacing.',
  'commandGuide.ARRAYRECT.description': 'Copy the selection into a grid of rows and columns.',
  'commandGuide.ARRAYPOLAR.name': 'Polar array',
  'commandGuide.ARRAYPOLAR.syntax':
    'Select objects → ARRAYPOLAR items[,fill angle] → click the center point.',
  'commandGuide.ARRAYPOLAR.description':
    'Copy and rotate the selection evenly around a center point.',
  'commandGuide.DIVIDE.name': 'Divide',
  'commandGuide.DIVIDE.syntax': 'Select linework, then DIVIDE number of segments.',
  'commandGuide.DIVIDE.description':
    'Place point markers that divide each selected object into equal lengths.',
  'commandGuide.NGON.name': 'Regular polygon',
  'commandGuide.NGON.syntax':
    'NGON [sides] → click the center → click the radius; I or C switches inscribed/circumscribed.',
  'commandGuide.NGON.description': 'Draw an equal-sided closed polygon.',
  'commandGuide.ANGLE.name': 'Angle',
  'commandGuide.ANGLE.syntax': 'Select the first line, then the second line.',
  'commandGuide.ANGLE.description': 'Show the angle between two lines and its supplement.',
  'commandGuide.ID.name': 'Point coordinates',
  'commandGuide.ID.syntax': 'Click points; object snaps apply.',
  'commandGuide.ID.description': 'Show the drawing X and Y coordinates of a picked point.',
  'modifyTool.error.closed':
    'Closed shapes are not supported here; pick an open line or polyline.',
  'modifyTool.error.degenerate': 'The picked object has no usable length.',
  'modifyTool.error.noBoundary': 'No boundary edge lies beyond that end.',
  'modifyTool.error.parallel': 'The lines are parallel and cannot meet.',
  'modifyTool.error.radiusTooLarge': 'The radius is too large for these lines.',
  'modifyTool.error.distanceTooLarge': 'The chamfer distance is longer than the line.',
  'modifyTool.error.notEndSegment': 'Pick the first or last segment of a polyline.',
  'modifyTool.error.atEnd': 'Pick a point inside the object, not at its end.',
  'modifyTool.error.nothingLeft': 'Nothing would remain of the object.',
  'modifyTool.error.tooShort': 'The object would become shorter than zero.',
  'modifyTool.error.invalid': 'The value is not valid.',
  'modifyTool.error.sameObject': 'Pick two different objects.',
  'modifyTool.error.noObject': 'No line, polyline, arc or circle was found there.',
  'modifyTool.error.noSelection': 'Select objects first.',
  'modifyTool.error.locked': 'This drawing is read-only.',
  'modifyTool.extend.pick':
    'EXTEND: click near the end of a line or polyline to extend it to the next boundary · Esc exits',
  'modifyTool.extend.done': 'EXTEND: extended by {{distance}} · pick another end or press Esc',
  'modifyTool.fillet.first': 'FILLET (radius {{radius}}): select the first line or type a radius',
  'modifyTool.fillet.second': 'FILLET (radius {{radius}}): select the second line',
  'modifyTool.fillet.done':
    'FILLET: done (radius {{radius}}) · select the next first line or press Esc',
  'modifyTool.chamfer.first':
    'CHAMFER (distances {{first}}, {{second}}): select the first line or type distance[,distance]',
  'modifyTool.chamfer.second': 'CHAMFER (distances {{first}}, {{second}}): select the second line',
  'modifyTool.chamfer.done': 'CHAMFER: done · select the next first line or press Esc',
  'modifyTool.break.first': 'BREAK: select the object at the first break point',
  'modifyTool.break.second': 'BREAK: specify the second break point',
  'modifyTool.break.done': 'BREAK: done · select the next object or press Esc',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT: click the point where the object is split',
  'modifyTool.breakAtPoint.done':
    'BREAKATPOINT: split into {{count}} part(s) · click another point or press Esc',
  'modifyTool.lengthen.delta': 'LENGTHEN: type the change in length (negative shortens)',
  'modifyTool.lengthen.pick':
    'LENGTHEN ({{delta}}): click near the end to change · type a new value · Esc exits',
  'modifyTool.lengthen.done': 'LENGTHEN: new length {{length}} · pick another end or press Esc',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR: type the number of items[,fill angle]',
  'modifyTool.arrayPolar.center': 'ARRAYPOLAR ({{count}} items, {{angle}}°): click the center point',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR: created {{count}} object(s)',
  'modifyTool.ngon.center':
    'POLYGON {{sides}} sides ({{mode}}): click the center · type a side count · I/C switches inscribed/circumscribed',
  'modifyTool.ngon.radius': 'POLYGON {{sides}} sides ({{mode}}): click the radius point',
  'modifyTool.ngon.inscribed': 'inscribed',
  'modifyTool.ngon.circumscribed': 'circumscribed',
  'modifyTool.angle.first': 'ANGLE: select the first line',
  'modifyTool.angle.second': 'ANGLE: select the second line',
  'modifyTool.angle.result': 'ANGLE: {{degrees}}° (supplement {{supplement}}°)',
  'modifyTool.id.pick': 'ID: click a point to show its coordinates · Esc exits',
  'modifyTool.id.result': 'ID: X = {{x}}  Y = {{y}}',
  'modifyTool.join.none': 'JOIN: no selected ends touch; nothing was joined.',
  'modifyTool.join.done': 'JOIN: {{sources}} object(s) joined into {{count}} polyline(s)',
  'modifyTool.divide.count': 'DIVIDE: select linework, then type DIVIDE and the number of segments (2–1000)',
  'modifyTool.divide.done': 'DIVIDE: placed {{count}} point marker(s)',
  'modifyTool.arrayRect.usage':
    'ARRAYRECT: select objects, then type rows,columns,row spacing,column spacing',
  'modifyTool.arrayRect.done': 'ARRAYRECT: created {{count}} object(s)',
};

type DrawingToolDictionary = typeof en;

const enAU: DrawingToolDictionary = {
  ...en,
  'commandGuide.ARRAYPOLAR.syntax':
    'Select objects → ARRAYPOLAR items[,fill angle] → click the centre point.',
  'commandGuide.ARRAYPOLAR.description':
    'Copy and rotate the selection evenly around a centre point.',
  'commandGuide.NGON.syntax':
    'NGON [sides] → click the centre → click the radius; I or C switches inscribed/circumscribed.',
  'modifyTool.arrayPolar.center': 'ARRAYPOLAR ({{count}} items, {{angle}}°): click the centre point',
  'modifyTool.ngon.center':
    'POLYGON {{sides}} sides ({{mode}}): click the centre · type a side count · I/C switches inscribed/circumscribed',
};

const vi: DrawingToolDictionary = {
  'drawMenu.modify': 'Sửa đổi',
  'commandGuide.EXTEND.name': 'Kéo dài',
  'commandGuide.EXTEND.syntax':
    'Chạy EXTEND, rồi bấm gần đầu mút của từng đường thẳng hoặc polyline cần kéo dài.',
  'commandGuide.EXTEND.description':
    'Kéo dài đường thẳng hoặc polyline hở tới cạnh biên gần nhất phía sau đầu mút đã chọn.',
  'commandGuide.FILLET.name': 'Bo góc',
  'commandGuide.FILLET.syntax':
    'FILLET [bán kính] → đường thứ nhất → đường thứ hai; có thể gõ bán kính bất cứ lúc nào. Bán kính 0 tạo góc nhọn.',
  'commandGuide.FILLET.description':
    'Cắt hoặc kéo dài hai đường cho gặp nhau và bo góc bằng cung tiếp tuyến.',
  'commandGuide.CHAMFER.name': 'Vát góc',
  'commandGuide.CHAMFER.syntax':
    'CHAMFER [khoảng cách[,khoảng cách]] → đường thứ nhất → đường thứ hai.',
  'commandGuide.CHAMFER.description':
    'Cắt hoặc kéo dài hai đường và vát góc bằng một đoạn thẳng.',
  'commandGuide.BREAK.name': 'Ngắt đoạn',
  'commandGuide.BREAK.syntax': 'Bấm vào đối tượng tại điểm ngắt thứ nhất, rồi bấm điểm thứ hai.',
  'commandGuide.BREAK.description':
    'Xóa phần đường thẳng, polyline, cung hoặc đường tròn nằm giữa hai điểm.',
  'commandGuide.BREAKATPOINT.name': 'Tách tại điểm',
  'commandGuide.BREAKATPOINT.syntax':
    'Bấm vào điểm trên đường thẳng, polyline, cung hoặc đường tròn cần tách.',
  'commandGuide.BREAKATPOINT.description':
    'Tách một đối tượng thành hai mà không làm mất chiều dài nào.',
  'commandGuide.JOIN.name': 'Nối',
  'commandGuide.JOIN.syntax':
    'Chọn các đường thẳng và polyline có đầu mút chạm nhau, rồi chạy JOIN.',
  'commandGuide.JOIN.description':
    'Gộp các nét nối tiếp nhau thành một polyline, tự khép kín khi hai đầu gặp nhau.',
  'commandGuide.LENGTHEN.name': 'Đổi chiều dài',
  'commandGuide.LENGTHEN.syntax':
    'LENGTHEN [độ thay đổi] → bấm gần đầu mút cần đổi; giá trị âm sẽ làm ngắn lại.',
  'commandGuide.LENGTHEN.description':
    'Thay đổi chiều dài đường thẳng hoặc polyline tại đầu mút đã chọn.',
  'commandGuide.ARRAYRECT.name': 'Mảng chữ nhật',
  'commandGuide.ARRAYRECT.syntax':
    'Chọn đối tượng, rồi nhập ARRAYRECT số hàng,số cột,khoảng cách hàng,khoảng cách cột.',
  'commandGuide.ARRAYRECT.description': 'Sao chép vùng chọn thành lưới gồm nhiều hàng và cột.',
  'commandGuide.ARRAYPOLAR.name': 'Mảng tròn',
  'commandGuide.ARRAYPOLAR.syntax':
    'Chọn đối tượng → ARRAYPOLAR số phần tử[,góc phủ] → bấm điểm tâm.',
  'commandGuide.ARRAYPOLAR.description': 'Sao chép và xoay vùng chọn đều quanh một điểm tâm.',
  'commandGuide.DIVIDE.name': 'Chia đều',
  'commandGuide.DIVIDE.syntax': 'Chọn nét vẽ, rồi nhập DIVIDE số đoạn.',
  'commandGuide.DIVIDE.description':
    'Đặt các điểm đánh dấu chia mỗi đối tượng đã chọn thành các đoạn dài bằng nhau.',
  'commandGuide.NGON.name': 'Đa giác đều',
  'commandGuide.NGON.syntax':
    'NGON [số cạnh] → bấm tâm → bấm điểm bán kính; I hoặc C đổi giữa nội tiếp/ngoại tiếp.',
  'commandGuide.NGON.description': 'Vẽ một đa giác khép kín có các cạnh bằng nhau.',
  'commandGuide.ANGLE.name': 'Đo góc',
  'commandGuide.ANGLE.syntax': 'Chọn đường thứ nhất, rồi chọn đường thứ hai.',
  'commandGuide.ANGLE.description': 'Hiện góc giữa hai đường và góc bù của nó.',
  'commandGuide.ID.name': 'Tọa độ điểm',
  'commandGuide.ID.syntax': 'Bấm các điểm; bắt điểm đối tượng vẫn hoạt động.',
  'commandGuide.ID.description': 'Hiện tọa độ X và Y trên bản vẽ của điểm được chọn.',
  'modifyTool.error.closed':
    'Không hỗ trợ hình khép kín ở lệnh này; hãy chọn đường thẳng hoặc polyline hở.',
  'modifyTool.error.degenerate': 'Đối tượng được chọn không có chiều dài dùng được.',
  'modifyTool.error.noBoundary': 'Không có cạnh biên nào phía sau đầu mút đó.',
  'modifyTool.error.parallel': 'Hai đường song song nên không thể gặp nhau.',
  'modifyTool.error.radiusTooLarge': 'Bán kính quá lớn so với hai đường này.',
  'modifyTool.error.distanceTooLarge': 'Khoảng cách vát dài hơn đường thẳng.',
  'modifyTool.error.notEndSegment': 'Hãy chọn đoạn đầu hoặc đoạn cuối của polyline.',
  'modifyTool.error.atEnd': 'Hãy chọn một điểm nằm trong đối tượng, không phải ở đầu mút.',
  'modifyTool.error.nothingLeft': 'Đối tượng sẽ không còn lại phần nào.',
  'modifyTool.error.tooShort': 'Đối tượng sẽ ngắn hơn 0.',
  'modifyTool.error.invalid': 'Giá trị không hợp lệ.',
  'modifyTool.error.sameObject': 'Hãy chọn hai đối tượng khác nhau.',
  'modifyTool.error.noObject': 'Không tìm thấy đường thẳng, polyline, cung hay đường tròn ở đó.',
  'modifyTool.error.noSelection': 'Hãy chọn đối tượng trước.',
  'modifyTool.error.locked': 'Bản vẽ này chỉ được xem.',
  'modifyTool.extend.pick':
    'EXTEND: bấm gần đầu mút của đường thẳng hoặc polyline để kéo dài tới biên kế tiếp · Esc để thoát',
  'modifyTool.extend.done': 'EXTEND: đã kéo dài thêm {{distance}} · chọn đầu mút khác hoặc nhấn Esc',
  'modifyTool.fillet.first':
    'FILLET (bán kính {{radius}}): chọn đường thứ nhất hoặc gõ bán kính',
  'modifyTool.fillet.second': 'FILLET (bán kính {{radius}}): chọn đường thứ hai',
  'modifyTool.fillet.done':
    'FILLET: đã xong (bán kính {{radius}}) · chọn đường thứ nhất tiếp theo hoặc nhấn Esc',
  'modifyTool.chamfer.first':
    'CHAMFER (khoảng cách {{first}}, {{second}}): chọn đường thứ nhất hoặc gõ khoảng cách[,khoảng cách]',
  'modifyTool.chamfer.second':
    'CHAMFER (khoảng cách {{first}}, {{second}}): chọn đường thứ hai',
  'modifyTool.chamfer.done': 'CHAMFER: đã xong · chọn đường thứ nhất tiếp theo hoặc nhấn Esc',
  'modifyTool.break.first': 'BREAK: chọn đối tượng tại điểm ngắt thứ nhất',
  'modifyTool.break.second': 'BREAK: chỉ định điểm ngắt thứ hai',
  'modifyTool.break.done': 'BREAK: đã xong · chọn đối tượng tiếp theo hoặc nhấn Esc',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT: bấm vào điểm cần tách đối tượng',
  'modifyTool.breakAtPoint.done':
    'BREAKATPOINT: đã tách thành {{count}} phần · bấm điểm khác hoặc nhấn Esc',
  'modifyTool.lengthen.delta': 'LENGTHEN: gõ độ thay đổi chiều dài (giá trị âm làm ngắn lại)',
  'modifyTool.lengthen.pick':
    'LENGTHEN ({{delta}}): bấm gần đầu mút cần đổi · gõ giá trị mới · Esc để thoát',
  'modifyTool.lengthen.done':
    'LENGTHEN: chiều dài mới {{length}} · chọn đầu mút khác hoặc nhấn Esc',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR: gõ số phần tử[,góc phủ]',
  'modifyTool.arrayPolar.center':
    'ARRAYPOLAR ({{count}} phần tử, {{angle}}°): bấm điểm tâm',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR: đã tạo {{count}} đối tượng',
  'modifyTool.ngon.center':
    'ĐA GIÁC {{sides}} cạnh ({{mode}}): bấm tâm · gõ số cạnh · I/C đổi nội tiếp/ngoại tiếp',
  'modifyTool.ngon.radius': 'ĐA GIÁC {{sides}} cạnh ({{mode}}): bấm điểm bán kính',
  'modifyTool.ngon.inscribed': 'nội tiếp',
  'modifyTool.ngon.circumscribed': 'ngoại tiếp',
  'modifyTool.angle.first': 'ANGLE: chọn đường thứ nhất',
  'modifyTool.angle.second': 'ANGLE: chọn đường thứ hai',
  'modifyTool.angle.result': 'ANGLE: {{degrees}}° (góc bù {{supplement}}°)',
  'modifyTool.id.pick': 'ID: bấm một điểm để xem tọa độ · Esc để thoát',
  'modifyTool.id.result': 'ID: X = {{x}}  Y = {{y}}',
  'modifyTool.join.none': 'JOIN: không có đầu mút nào chạm nhau; chưa nối gì.',
  'modifyTool.join.done': 'JOIN: đã nối {{sources}} đối tượng thành {{count}} polyline',
  'modifyTool.divide.count':
    'DIVIDE: chọn nét vẽ, rồi gõ DIVIDE và số đoạn (2–1000)',
  'modifyTool.divide.done': 'DIVIDE: đã đặt {{count}} điểm đánh dấu',
  'modifyTool.arrayRect.usage':
    'ARRAYRECT: chọn đối tượng, rồi gõ số hàng,số cột,khoảng cách hàng,khoảng cách cột',
  'modifyTool.arrayRect.done': 'ARRAYRECT: đã tạo {{count}} đối tượng',
};

const fr: DrawingToolDictionary = {
  'drawMenu.modify': 'Modifier',
  'commandGuide.EXTEND.name': 'Prolonger',
  'commandGuide.EXTEND.syntax':
    'Lancez EXTEND, puis cliquez près de l’extrémité de chaque ligne ou polyligne à prolonger.',
  'commandGuide.EXTEND.description':
    'Prolonge une ligne ou polyligne ouverte jusqu’à l’arête limite suivante au-delà de l’extrémité choisie.',
  'commandGuide.FILLET.name': 'Raccord',
  'commandGuide.FILLET.syntax':
    'FILLET [rayon] → première ligne → deuxième ligne ; saisissez un rayon à tout moment. Un rayon 0 crée un angle vif.',
  'commandGuide.FILLET.description':
    'Ajuste ou prolonge deux lignes jusqu’à leur rencontre et arrondit l’angle par un arc tangent.',
  'commandGuide.CHAMFER.name': 'Chanfrein',
  'commandGuide.CHAMFER.syntax':
    'CHAMFER [distance[,distance]] → première ligne → deuxième ligne.',
  'commandGuide.CHAMFER.description':
    'Ajuste ou prolonge deux lignes et biseaute l’angle par un segment droit.',
  'commandGuide.BREAK.name': 'Couper',
  'commandGuide.BREAK.syntax':
    'Cliquez l’objet au premier point de coupure, puis le deuxième point.',
  'commandGuide.BREAK.description':
    'Supprime la partie d’une ligne, polyligne, d’un arc ou d’un cercle entre deux points.',
  'commandGuide.BREAKATPOINT.name': 'Couper au point',
  'commandGuide.BREAKATPOINT.syntax':
    'Cliquez le point d’une ligne, polyligne, d’un arc ou d’un cercle où le scinder.',
  'commandGuide.BREAKATPOINT.description':
    'Scinde un objet en deux sans supprimer de longueur.',
  'commandGuide.JOIN.name': 'Joindre',
  'commandGuide.JOIN.syntax':
    'Sélectionnez des lignes et polylignes dont les extrémités se touchent, puis lancez JOIN.',
  'commandGuide.JOIN.description':
    'Fusionne les tracés connectés en une polyligne, fermée si les extrémités se rejoignent.',
  'commandGuide.LENGTHEN.name': 'Modifier la longueur',
  'commandGuide.LENGTHEN.syntax':
    'LENGTHEN [delta] → cliquez près de l’extrémité à modifier ; un delta négatif raccourcit.',
  'commandGuide.LENGTHEN.description':
    'Modifie la longueur d’une ligne ou polyligne à l’extrémité choisie.',
  'commandGuide.ARRAYRECT.name': 'Réseau rectangulaire',
  'commandGuide.ARRAYRECT.syntax':
    'Sélectionnez des objets, puis ARRAYRECT lignes,colonnes,espacement des lignes,espacement des colonnes.',
  'commandGuide.ARRAYRECT.description':
    'Copie la sélection dans une grille de lignes et de colonnes.',
  'commandGuide.ARRAYPOLAR.name': 'Réseau polaire',
  'commandGuide.ARRAYPOLAR.syntax':
    'Sélectionnez des objets → ARRAYPOLAR éléments[,angle à décrire] → cliquez le centre.',
  'commandGuide.ARRAYPOLAR.description':
    'Copie et fait pivoter la sélection régulièrement autour d’un centre.',
  'commandGuide.DIVIDE.name': 'Diviser',
  'commandGuide.DIVIDE.syntax': 'Sélectionnez des tracés, puis DIVIDE nombre de segments.',
  'commandGuide.DIVIDE.description':
    'Place des repères de point qui divisent chaque objet sélectionné en longueurs égales.',
  'commandGuide.NGON.name': 'Polygone régulier',
  'commandGuide.NGON.syntax':
    'NGON [côtés] → cliquez le centre → cliquez le rayon ; I ou C bascule inscrit/circonscrit.',
  'commandGuide.NGON.description': 'Dessine un polygone fermé à côtés égaux.',
  'commandGuide.ANGLE.name': 'Angle',
  'commandGuide.ANGLE.syntax': 'Sélectionnez la première ligne, puis la deuxième.',
  'commandGuide.ANGLE.description': 'Affiche l’angle entre deux lignes et son supplément.',
  'commandGuide.ID.name': 'Coordonnées du point',
  'commandGuide.ID.syntax': 'Cliquez des points ; les accrochages aux objets s’appliquent.',
  'commandGuide.ID.description': 'Affiche les coordonnées X et Y du dessin pour un point choisi.',
  'modifyTool.error.closed':
    'Les formes fermées ne sont pas prises en charge ici ; choisissez une ligne ou polyligne ouverte.',
  'modifyTool.error.degenerate': 'L’objet choisi n’a pas de longueur exploitable.',
  'modifyTool.error.noBoundary': 'Aucune arête limite au-delà de cette extrémité.',
  'modifyTool.error.parallel': 'Les lignes sont parallèles et ne peuvent pas se rejoindre.',
  'modifyTool.error.radiusTooLarge': 'Le rayon est trop grand pour ces lignes.',
  'modifyTool.error.distanceTooLarge': 'La distance du chanfrein dépasse la longueur de la ligne.',
  'modifyTool.error.notEndSegment': 'Choisissez le premier ou le dernier segment d’une polyligne.',
  'modifyTool.error.atEnd': 'Choisissez un point à l’intérieur de l’objet, pas à son extrémité.',
  'modifyTool.error.nothingLeft': 'Il ne resterait rien de l’objet.',
  'modifyTool.error.tooShort': 'L’objet deviendrait plus court que zéro.',
  'modifyTool.error.invalid': 'La valeur n’est pas valide.',
  'modifyTool.error.sameObject': 'Choisissez deux objets différents.',
  'modifyTool.error.noObject': 'Aucune ligne, polyligne, aucun arc ni cercle à cet endroit.',
  'modifyTool.error.noSelection': 'Sélectionnez d’abord des objets.',
  'modifyTool.error.locked': 'Ce dessin est en lecture seule.',
  'modifyTool.extend.pick':
    'EXTEND : cliquez près de l’extrémité d’une ligne ou polyligne pour la prolonger jusqu’à la limite suivante · Échap pour quitter',
  'modifyTool.extend.done':
    'EXTEND : prolongé de {{distance}} · choisissez une autre extrémité ou appuyez sur Échap',
  'modifyTool.fillet.first':
    'FILLET (rayon {{radius}}) : sélectionnez la première ligne ou saisissez un rayon',
  'modifyTool.fillet.second': 'FILLET (rayon {{radius}}) : sélectionnez la deuxième ligne',
  'modifyTool.fillet.done':
    'FILLET : terminé (rayon {{radius}}) · sélectionnez la première ligne suivante ou appuyez sur Échap',
  'modifyTool.chamfer.first':
    'CHAMFER (distances {{first}}, {{second}}) : sélectionnez la première ligne ou saisissez distance[,distance]',
  'modifyTool.chamfer.second':
    'CHAMFER (distances {{first}}, {{second}}) : sélectionnez la deuxième ligne',
  'modifyTool.chamfer.done':
    'CHAMFER : terminé · sélectionnez la première ligne suivante ou appuyez sur Échap',
  'modifyTool.break.first': 'BREAK : sélectionnez l’objet au premier point de coupure',
  'modifyTool.break.second': 'BREAK : indiquez le deuxième point de coupure',
  'modifyTool.break.done': 'BREAK : terminé · sélectionnez l’objet suivant ou appuyez sur Échap',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT : cliquez le point où scinder l’objet',
  'modifyTool.breakAtPoint.done':
    'BREAKATPOINT : scindé en {{count}} partie(s) · cliquez un autre point ou appuyez sur Échap',
  'modifyTool.lengthen.delta':
    'LENGTHEN : saisissez la variation de longueur (négative pour raccourcir)',
  'modifyTool.lengthen.pick':
    'LENGTHEN ({{delta}}) : cliquez près de l’extrémité à modifier · saisissez une nouvelle valeur · Échap pour quitter',
  'modifyTool.lengthen.done':
    'LENGTHEN : nouvelle longueur {{length}} · choisissez une autre extrémité ou appuyez sur Échap',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR : saisissez le nombre d’éléments[,angle à décrire]',
  'modifyTool.arrayPolar.center':
    'ARRAYPOLAR ({{count}} éléments, {{angle}}°) : cliquez le centre',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR : {{count}} objet(s) créé(s)',
  'modifyTool.ngon.center':
    'POLYGONE {{sides}} côtés ({{mode}}) : cliquez le centre · saisissez un nombre de côtés · I/C bascule inscrit/circonscrit',
  'modifyTool.ngon.radius': 'POLYGONE {{sides}} côtés ({{mode}}) : cliquez le point du rayon',
  'modifyTool.ngon.inscribed': 'inscrit',
  'modifyTool.ngon.circumscribed': 'circonscrit',
  'modifyTool.angle.first': 'ANGLE : sélectionnez la première ligne',
  'modifyTool.angle.second': 'ANGLE : sélectionnez la deuxième ligne',
  'modifyTool.angle.result': 'ANGLE : {{degrees}}° (supplément {{supplement}}°)',
  'modifyTool.id.pick': 'ID : cliquez un point pour afficher ses coordonnées · Échap pour quitter',
  'modifyTool.id.result': 'ID : X = {{x}}  Y = {{y}}',
  'modifyTool.join.none':
    'JOIN : aucune extrémité sélectionnée ne se touche ; rien n’a été joint.',
  'modifyTool.join.done': 'JOIN : {{sources}} objet(s) joint(s) en {{count}} polyligne(s)',
  'modifyTool.divide.count':
    'DIVIDE : sélectionnez des tracés, puis saisissez DIVIDE et le nombre de segments (2–1000)',
  'modifyTool.divide.done': 'DIVIDE : {{count}} repère(s) de point placé(s)',
  'modifyTool.arrayRect.usage':
    'ARRAYRECT : sélectionnez des objets, puis saisissez lignes,colonnes,espacement des lignes,espacement des colonnes',
  'modifyTool.arrayRect.done': 'ARRAYRECT : {{count}} objet(s) créé(s)',
};

const de: DrawingToolDictionary = {
  'drawMenu.modify': 'Ändern',
  'commandGuide.EXTEND.name': 'Dehnen',
  'commandGuide.EXTEND.syntax':
    'EXTEND ausführen, dann nahe dem Ende jeder zu dehnenden Linie oder Polylinie klicken.',
  'commandGuide.EXTEND.description':
    'Verlängert eine offene Linie oder Polylinie bis zur nächsten Grenzkante hinter dem gewählten Ende.',
  'commandGuide.FILLET.name': 'Abrunden',
  'commandGuide.FILLET.syntax':
    'FILLET [Radius] → erste Linie → zweite Linie; ein Radius kann jederzeit eingegeben werden. Radius 0 erzeugt eine scharfe Ecke.',
  'commandGuide.FILLET.description':
    'Stutzt oder dehnt zwei Linien, bis sie sich treffen, und rundet die Ecke mit einem tangentialen Bogen ab.',
  'commandGuide.CHAMFER.name': 'Fase',
  'commandGuide.CHAMFER.syntax': 'CHAMFER [Abstand[,Abstand]] → erste Linie → zweite Linie.',
  'commandGuide.CHAMFER.description':
    'Stutzt oder dehnt zwei Linien und schrägt die Ecke mit einem geraden Segment ab.',
  'commandGuide.BREAK.name': 'Bruch',
  'commandGuide.BREAK.syntax':
    'Das Objekt am ersten Bruchpunkt anklicken, dann den zweiten Punkt.',
  'commandGuide.BREAK.description':
    'Entfernt den Teil einer Linie, Polylinie, eines Bogens oder Kreises zwischen zwei Punkten.',
  'commandGuide.BREAKATPOINT.name': 'Bruch am Punkt',
  'commandGuide.BREAKATPOINT.syntax':
    'Den Punkt auf einer Linie, Polylinie, einem Bogen oder Kreis anklicken, an dem geteilt wird.',
  'commandGuide.BREAKATPOINT.description':
    'Teilt ein Objekt in zwei, ohne Länge zu entfernen.',
  'commandGuide.JOIN.name': 'Verbinden',
  'commandGuide.JOIN.syntax':
    'Linien und Polylinien mit sich berührenden Enden wählen, dann JOIN ausführen.',
  'commandGuide.JOIN.description':
    'Fasst verbundene Linien zu einer Polylinie zusammen und schließt sie, wenn sich die Enden treffen.',
  'commandGuide.LENGTHEN.name': 'Länge ändern',
  'commandGuide.LENGTHEN.syntax':
    'LENGTHEN [Delta] → nahe dem zu ändernden Ende klicken; ein negatives Delta kürzt.',
  'commandGuide.LENGTHEN.description':
    'Ändert die Länge einer Linie oder Polylinie am gewählten Ende.',
  'commandGuide.ARRAYRECT.name': 'Rechteckige Anordnung',
  'commandGuide.ARRAYRECT.syntax':
    'Objekte wählen, dann ARRAYRECT Zeilen,Spalten,Zeilenabstand,Spaltenabstand.',
  'commandGuide.ARRAYRECT.description':
    'Kopiert die Auswahl in ein Raster aus Zeilen und Spalten.',
  'commandGuide.ARRAYPOLAR.name': 'Polare Anordnung',
  'commandGuide.ARRAYPOLAR.syntax':
    'Objekte wählen → ARRAYPOLAR Elemente[,Füllwinkel] → Mittelpunkt anklicken.',
  'commandGuide.ARRAYPOLAR.description':
    'Kopiert und dreht die Auswahl gleichmäßig um einen Mittelpunkt.',
  'commandGuide.DIVIDE.name': 'Teilen',
  'commandGuide.DIVIDE.syntax': 'Linien wählen, dann DIVIDE Anzahl der Segmente.',
  'commandGuide.DIVIDE.description':
    'Setzt Punktmarkierungen, die jedes gewählte Objekt in gleich lange Abschnitte teilen.',
  'commandGuide.NGON.name': 'Regelmäßiges Polygon',
  'commandGuide.NGON.syntax':
    'NGON [Seiten] → Mittelpunkt anklicken → Radius anklicken; I oder C wechselt Inkreis/Umkreis.',
  'commandGuide.NGON.description': 'Zeichnet ein geschlossenes Polygon mit gleich langen Seiten.',
  'commandGuide.ANGLE.name': 'Winkel',
  'commandGuide.ANGLE.syntax': 'Die erste Linie wählen, dann die zweite Linie.',
  'commandGuide.ANGLE.description':
    'Zeigt den Winkel zwischen zwei Linien und seinen Ergänzungswinkel.',
  'commandGuide.ID.name': 'Punktkoordinaten',
  'commandGuide.ID.syntax': 'Punkte anklicken; Objektfänge gelten.',
  'commandGuide.ID.description': 'Zeigt die X- und Y-Zeichnungskoordinaten eines gewählten Punkts.',
  'modifyTool.error.closed':
    'Geschlossene Formen werden hier nicht unterstützt; eine offene Linie oder Polylinie wählen.',
  'modifyTool.error.degenerate': 'Das gewählte Objekt hat keine nutzbare Länge.',
  'modifyTool.error.noBoundary': 'Hinter diesem Ende liegt keine Grenzkante.',
  'modifyTool.error.parallel': 'Die Linien sind parallel und können sich nicht treffen.',
  'modifyTool.error.radiusTooLarge': 'Der Radius ist für diese Linien zu groß.',
  'modifyTool.error.distanceTooLarge': 'Der Fasenabstand ist länger als die Linie.',
  'modifyTool.error.notEndSegment': 'Das erste oder letzte Segment einer Polylinie wählen.',
  'modifyTool.error.atEnd': 'Einen Punkt innerhalb des Objekts wählen, nicht an seinem Ende.',
  'modifyTool.error.nothingLeft': 'Vom Objekt würde nichts übrig bleiben.',
  'modifyTool.error.tooShort': 'Das Objekt würde kürzer als null.',
  'modifyTool.error.invalid': 'Der Wert ist ungültig.',
  'modifyTool.error.sameObject': 'Zwei verschiedene Objekte wählen.',
  'modifyTool.error.noObject': 'Dort wurde keine Linie, Polylinie, kein Bogen und kein Kreis gefunden.',
  'modifyTool.error.noSelection': 'Zuerst Objekte auswählen.',
  'modifyTool.error.locked': 'Diese Zeichnung ist schreibgeschützt.',
  'modifyTool.extend.pick':
    'EXTEND: nahe dem Ende einer Linie oder Polylinie klicken, um bis zur nächsten Grenze zu dehnen · Esc beendet',
  'modifyTool.extend.done':
    'EXTEND: um {{distance}} gedehnt · ein weiteres Ende wählen oder Esc drücken',
  'modifyTool.fillet.first': 'FILLET (Radius {{radius}}): erste Linie wählen oder Radius eingeben',
  'modifyTool.fillet.second': 'FILLET (Radius {{radius}}): zweite Linie wählen',
  'modifyTool.fillet.done':
    'FILLET: fertig (Radius {{radius}}) · nächste erste Linie wählen oder Esc drücken',
  'modifyTool.chamfer.first':
    'CHAMFER (Abstände {{first}}, {{second}}): erste Linie wählen oder Abstand[,Abstand] eingeben',
  'modifyTool.chamfer.second': 'CHAMFER (Abstände {{first}}, {{second}}): zweite Linie wählen',
  'modifyTool.chamfer.done': 'CHAMFER: fertig · nächste erste Linie wählen oder Esc drücken',
  'modifyTool.break.first': 'BREAK: Objekt am ersten Bruchpunkt wählen',
  'modifyTool.break.second': 'BREAK: zweiten Bruchpunkt angeben',
  'modifyTool.break.done': 'BREAK: fertig · nächstes Objekt wählen oder Esc drücken',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT: den Punkt anklicken, an dem das Objekt geteilt wird',
  'modifyTool.breakAtPoint.done':
    'BREAKATPOINT: in {{count}} Teil(e) geteilt · weiteren Punkt anklicken oder Esc drücken',
  'modifyTool.lengthen.delta': 'LENGTHEN: Längenänderung eingeben (negativ kürzt)',
  'modifyTool.lengthen.pick':
    'LENGTHEN ({{delta}}): nahe dem zu ändernden Ende klicken · neuen Wert eingeben · Esc beendet',
  'modifyTool.lengthen.done':
    'LENGTHEN: neue Länge {{length}} · ein weiteres Ende wählen oder Esc drücken',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR: Anzahl der Elemente[,Füllwinkel] eingeben',
  'modifyTool.arrayPolar.center':
    'ARRAYPOLAR ({{count}} Elemente, {{angle}}°): Mittelpunkt anklicken',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR: {{count}} Objekt(e) erstellt',
  'modifyTool.ngon.center':
    'POLYGON {{sides}} Seiten ({{mode}}): Mittelpunkt anklicken · Seitenzahl eingeben · I/C wechselt Inkreis/Umkreis',
  'modifyTool.ngon.radius': 'POLYGON {{sides}} Seiten ({{mode}}): Radiuspunkt anklicken',
  'modifyTool.ngon.inscribed': 'Inkreis',
  'modifyTool.ngon.circumscribed': 'Umkreis',
  'modifyTool.angle.first': 'ANGLE: erste Linie wählen',
  'modifyTool.angle.second': 'ANGLE: zweite Linie wählen',
  'modifyTool.angle.result': 'ANGLE: {{degrees}}° (Ergänzung {{supplement}}°)',
  'modifyTool.id.pick': 'ID: einen Punkt anklicken, um seine Koordinaten zu zeigen · Esc beendet',
  'modifyTool.id.result': 'ID: X = {{x}}  Y = {{y}}',
  'modifyTool.join.none':
    'JOIN: keine gewählten Enden berühren sich; es wurde nichts verbunden.',
  'modifyTool.join.done': 'JOIN: {{sources}} Objekt(e) zu {{count}} Polylinie(n) verbunden',
  'modifyTool.divide.count':
    'DIVIDE: Linien wählen, dann DIVIDE und die Anzahl der Segmente (2–1000) eingeben',
  'modifyTool.divide.done': 'DIVIDE: {{count}} Punktmarkierung(en) gesetzt',
  'modifyTool.arrayRect.usage':
    'ARRAYRECT: Objekte wählen, dann Zeilen,Spalten,Zeilenabstand,Spaltenabstand eingeben',
  'modifyTool.arrayRect.done': 'ARRAYRECT: {{count}} Objekt(e) erstellt',
};

const hi: DrawingToolDictionary = {
  'drawMenu.modify': 'संशोधित करें',
  'commandGuide.EXTEND.name': 'बढ़ाएँ',
  'commandGuide.EXTEND.syntax':
    'EXTEND चलाएँ, फिर हर रेखा या पॉलीलाइन के उस सिरे के पास क्लिक करें जिसे बढ़ाना है।',
  'commandGuide.EXTEND.description':
    'खुली रेखा या पॉलीलाइन को चुने गए सिरे के आगे अगले सीमा किनारे तक लंबा करें।',
  'commandGuide.FILLET.name': 'फ़िलेट',
  'commandGuide.FILLET.syntax':
    'FILLET [त्रिज्या] → पहली रेखा → दूसरी रेखा; त्रिज्या कभी भी टाइप करें। त्रिज्या 0 नुकीला कोना बनाती है।',
  'commandGuide.FILLET.description':
    'दो रेखाओं को ट्रिम या बढ़ाकर मिलाएँ और कोने को स्पर्शी चाप से गोल करें।',
  'commandGuide.CHAMFER.name': 'चैम्फ़र',
  'commandGuide.CHAMFER.syntax': 'CHAMFER [दूरी[,दूरी]] → पहली रेखा → दूसरी रेखा।',
  'commandGuide.CHAMFER.description':
    'दो रेखाओं को ट्रिम या बढ़ाएँ और कोने को सीधे खंड से तिरछा काटें।',
  'commandGuide.BREAK.name': 'तोड़ें',
  'commandGuide.BREAK.syntax': 'पहले ब्रेक बिंदु पर ऑब्जेक्ट क्लिक करें, फिर दूसरा बिंदु।',
  'commandGuide.BREAK.description':
    'रेखा, पॉलीलाइन, चाप या वृत्त का दो बिंदुओं के बीच का भाग हटाएँ।',
  'commandGuide.BREAKATPOINT.name': 'बिंदु पर तोड़ें',
  'commandGuide.BREAKATPOINT.syntax':
    'रेखा, पॉलीलाइन, चाप या वृत्त पर वह बिंदु क्लिक करें जहाँ उसे विभाजित करना है।',
  'commandGuide.BREAKATPOINT.description':
    'कोई लंबाई हटाए बिना एक ऑब्जेक्ट को दो में विभाजित करें।',
  'commandGuide.JOIN.name': 'जोड़ें',
  'commandGuide.JOIN.syntax':
    'ऐसी रेखाएँ और पॉलीलाइन चुनें जिनके सिरे मिलते हों, फिर JOIN चलाएँ।',
  'commandGuide.JOIN.description':
    'जुड़े हुए रेखाकर्म को एक पॉलीलाइन में मिलाएँ; सिरे मिलने पर उसे बंद करें।',
  'commandGuide.LENGTHEN.name': 'लंबाई बदलें',
  'commandGuide.LENGTHEN.syntax':
    'LENGTHEN [अंतर] → बदलने वाले सिरे के पास क्लिक करें; ऋणात्मक अंतर छोटा करता है।',
  'commandGuide.LENGTHEN.description': 'चुने गए सिरे पर रेखा या पॉलीलाइन की लंबाई बदलें।',
  'commandGuide.ARRAYRECT.name': 'आयताकार ऐरे',
  'commandGuide.ARRAYRECT.syntax':
    'ऑब्जेक्ट चुनें, फिर ARRAYRECT पंक्तियाँ,स्तंभ,पंक्ति अंतराल,स्तंभ अंतराल।',
  'commandGuide.ARRAYRECT.description': 'चयन को पंक्तियों और स्तंभों की ग्रिड में कॉपी करें।',
  'commandGuide.ARRAYPOLAR.name': 'ध्रुवीय ऐरे',
  'commandGuide.ARRAYPOLAR.syntax':
    'ऑब्जेक्ट चुनें → ARRAYPOLAR आइटम[,भराव कोण] → केंद्र बिंदु क्लिक करें।',
  'commandGuide.ARRAYPOLAR.description':
    'चयन को एक केंद्र बिंदु के चारों ओर समान रूप से कॉपी और घुमाएँ।',
  'commandGuide.DIVIDE.name': 'विभाजित करें',
  'commandGuide.DIVIDE.syntax': 'रेखाकर्म चुनें, फिर DIVIDE खंडों की संख्या।',
  'commandGuide.DIVIDE.description':
    'ऐसे बिंदु चिह्न रखें जो हर चुने गए ऑब्जेक्ट को बराबर लंबाइयों में बाँटें।',
  'commandGuide.NGON.name': 'नियमित बहुभुज',
  'commandGuide.NGON.syntax':
    'NGON [भुजाएँ] → केंद्र क्लिक करें → त्रिज्या क्लिक करें; I या C अंतर्निहित/परिगत बदलता है।',
  'commandGuide.NGON.description': 'बराबर भुजाओं वाला बंद बहुभुज बनाएँ।',
  'commandGuide.ANGLE.name': 'कोण',
  'commandGuide.ANGLE.syntax': 'पहली रेखा चुनें, फिर दूसरी रेखा।',
  'commandGuide.ANGLE.description': 'दो रेखाओं के बीच का कोण और उसका संपूरक दिखाएँ।',
  'commandGuide.ID.name': 'बिंदु निर्देशांक',
  'commandGuide.ID.syntax': 'बिंदु क्लिक करें; ऑब्जेक्ट स्नैप लागू होते हैं।',
  'commandGuide.ID.description': 'चुने गए बिंदु के ड्रॉइंग X और Y निर्देशांक दिखाएँ।',
  'modifyTool.error.closed':
    'यहाँ बंद आकृतियाँ समर्थित नहीं हैं; खुली रेखा या पॉलीलाइन चुनें।',
  'modifyTool.error.degenerate': 'चुने गए ऑब्जेक्ट की कोई उपयोगी लंबाई नहीं है।',
  'modifyTool.error.noBoundary': 'उस सिरे के आगे कोई सीमा किनारा नहीं है।',
  'modifyTool.error.parallel': 'रेखाएँ समांतर हैं और मिल नहीं सकतीं।',
  'modifyTool.error.radiusTooLarge': 'इन रेखाओं के लिए त्रिज्या बहुत बड़ी है।',
  'modifyTool.error.distanceTooLarge': 'चैम्फ़र दूरी रेखा से लंबी है।',
  'modifyTool.error.notEndSegment': 'पॉलीलाइन का पहला या अंतिम खंड चुनें।',
  'modifyTool.error.atEnd': 'ऑब्जेक्ट के अंदर का बिंदु चुनें, उसके सिरे पर नहीं।',
  'modifyTool.error.nothingLeft': 'ऑब्जेक्ट का कुछ भी शेष नहीं रहेगा।',
  'modifyTool.error.tooShort': 'ऑब्जेक्ट शून्य से छोटा हो जाएगा।',
  'modifyTool.error.invalid': 'मान मान्य नहीं है।',
  'modifyTool.error.sameObject': 'दो अलग-अलग ऑब्जेक्ट चुनें।',
  'modifyTool.error.noObject': 'वहाँ कोई रेखा, पॉलीलाइन, चाप या वृत्त नहीं मिला।',
  'modifyTool.error.noSelection': 'पहले ऑब्जेक्ट चुनें।',
  'modifyTool.error.locked': 'यह ड्रॉइंग केवल पढ़ने के लिए है।',
  'modifyTool.extend.pick':
    'EXTEND: रेखा या पॉलीलाइन के सिरे के पास क्लिक करके उसे अगली सीमा तक बढ़ाएँ · बाहर निकलने के लिए Esc',
  'modifyTool.extend.done': 'EXTEND: {{distance}} बढ़ाया गया · दूसरा सिरा चुनें या Esc दबाएँ',
  'modifyTool.fillet.first': 'FILLET (त्रिज्या {{radius}}): पहली रेखा चुनें या त्रिज्या टाइप करें',
  'modifyTool.fillet.second': 'FILLET (त्रिज्या {{radius}}): दूसरी रेखा चुनें',
  'modifyTool.fillet.done':
    'FILLET: पूरा हुआ (त्रिज्या {{radius}}) · अगली पहली रेखा चुनें या Esc दबाएँ',
  'modifyTool.chamfer.first':
    'CHAMFER (दूरियाँ {{first}}, {{second}}): पहली रेखा चुनें या दूरी[,दूरी] टाइप करें',
  'modifyTool.chamfer.second': 'CHAMFER (दूरियाँ {{first}}, {{second}}): दूसरी रेखा चुनें',
  'modifyTool.chamfer.done': 'CHAMFER: पूरा हुआ · अगली पहली रेखा चुनें या Esc दबाएँ',
  'modifyTool.break.first': 'BREAK: पहले ब्रेक बिंदु पर ऑब्जेक्ट चुनें',
  'modifyTool.break.second': 'BREAK: दूसरा ब्रेक बिंदु दें',
  'modifyTool.break.done': 'BREAK: पूरा हुआ · अगला ऑब्जेक्ट चुनें या Esc दबाएँ',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT: वह बिंदु क्लिक करें जहाँ ऑब्जेक्ट विभाजित होगा',
  'modifyTool.breakAtPoint.done':
    'BREAKATPOINT: {{count}} भाग(ों) में विभाजित · दूसरा बिंदु क्लिक करें या Esc दबाएँ',
  'modifyTool.lengthen.delta': 'LENGTHEN: लंबाई में बदलाव टाइप करें (ऋणात्मक छोटा करता है)',
  'modifyTool.lengthen.pick':
    'LENGTHEN ({{delta}}): बदलने वाले सिरे के पास क्लिक करें · नया मान टाइप करें · बाहर निकलने के लिए Esc',
  'modifyTool.lengthen.done': 'LENGTHEN: नई लंबाई {{length}} · दूसरा सिरा चुनें या Esc दबाएँ',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR: आइटम की संख्या[,भराव कोण] टाइप करें',
  'modifyTool.arrayPolar.center':
    'ARRAYPOLAR ({{count}} आइटम, {{angle}}°): केंद्र बिंदु क्लिक करें',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR: {{count}} ऑब्जेक्ट बनाए गए',
  'modifyTool.ngon.center':
    'बहुभुज {{sides}} भुजाएँ ({{mode}}): केंद्र क्लिक करें · भुजाओं की संख्या टाइप करें · I/C अंतर्निहित/परिगत बदलता है',
  'modifyTool.ngon.radius': 'बहुभुज {{sides}} भुजाएँ ({{mode}}): त्रिज्या बिंदु क्लिक करें',
  'modifyTool.ngon.inscribed': 'अंतर्निहित',
  'modifyTool.ngon.circumscribed': 'परिगत',
  'modifyTool.angle.first': 'ANGLE: पहली रेखा चुनें',
  'modifyTool.angle.second': 'ANGLE: दूसरी रेखा चुनें',
  'modifyTool.angle.result': 'ANGLE: {{degrees}}° (संपूरक {{supplement}}°)',
  'modifyTool.id.pick': 'ID: निर्देशांक देखने के लिए बिंदु क्लिक करें · बाहर निकलने के लिए Esc',
  'modifyTool.id.result': 'ID: X = {{x}}  Y = {{y}}',
  'modifyTool.join.none': 'JOIN: चुने गए कोई सिरे नहीं मिलते; कुछ नहीं जोड़ा गया।',
  'modifyTool.join.done': 'JOIN: {{sources}} ऑब्जेक्ट {{count}} पॉलीलाइन में जोड़े गए',
  'modifyTool.divide.count':
    'DIVIDE: रेखाकर्म चुनें, फिर DIVIDE और खंडों की संख्या (2–1000) टाइप करें',
  'modifyTool.divide.done': 'DIVIDE: {{count}} बिंदु चिह्न रखे गए',
  'modifyTool.arrayRect.usage':
    'ARRAYRECT: ऑब्जेक्ट चुनें, फिर पंक्तियाँ,स्तंभ,पंक्ति अंतराल,स्तंभ अंतराल टाइप करें',
  'modifyTool.arrayRect.done': 'ARRAYRECT: {{count}} ऑब्जेक्ट बनाए गए',
};

const ko: DrawingToolDictionary = {
  'drawMenu.modify': '수정',
  'commandGuide.EXTEND.name': '연장',
  'commandGuide.EXTEND.syntax': 'EXTEND를 실행한 다음 연장할 각 선 또는 폴리선의 끝 근처를 클릭합니다.',
  'commandGuide.EXTEND.description':
    '열린 선 또는 폴리선을 선택한 끝 너머의 다음 경계 모서리까지 늘립니다.',
  'commandGuide.FILLET.name': '모깎기',
  'commandGuide.FILLET.syntax':
    'FILLET [반지름] → 첫 번째 선 → 두 번째 선; 반지름은 언제든 입력할 수 있습니다. 반지름 0은 뾰족한 모서리를 만듭니다.',
  'commandGuide.FILLET.description':
    '두 선을 자르거나 연장해 만나게 하고 접하는 호로 모서리를 둥글게 합니다.',
  'commandGuide.CHAMFER.name': '모따기',
  'commandGuide.CHAMFER.syntax': 'CHAMFER [거리[,거리]] → 첫 번째 선 → 두 번째 선.',
  'commandGuide.CHAMFER.description':
    '두 선을 자르거나 연장하고 직선 세그먼트로 모서리를 비스듬히 깎습니다.',
  'commandGuide.BREAK.name': '끊기',
  'commandGuide.BREAK.syntax': '첫 번째 끊기 점에서 객체를 클릭한 다음 두 번째 점을 클릭합니다.',
  'commandGuide.BREAK.description': '선, 폴리선, 호 또는 원에서 두 점 사이의 부분을 제거합니다.',
  'commandGuide.BREAKATPOINT.name': '점에서 끊기',
  'commandGuide.BREAKATPOINT.syntax': '선, 폴리선, 호 또는 원에서 나눌 점을 클릭합니다.',
  'commandGuide.BREAKATPOINT.description': '길이를 제거하지 않고 객체 하나를 둘로 나눕니다.',
  'commandGuide.JOIN.name': '결합',
  'commandGuide.JOIN.syntax': '끝이 맞닿은 선과 폴리선을 선택한 다음 JOIN을 실행합니다.',
  'commandGuide.JOIN.description':
    '연결된 선들을 하나의 폴리선으로 합치고, 끝이 만나면 닫습니다.',
  'commandGuide.LENGTHEN.name': '길이 조정',
  'commandGuide.LENGTHEN.syntax':
    'LENGTHEN [증분] → 변경할 끝 근처를 클릭합니다. 음수 증분은 짧게 만듭니다.',
  'commandGuide.LENGTHEN.description': '선택한 끝에서 선 또는 폴리선의 길이를 바꿉니다.',
  'commandGuide.ARRAYRECT.name': '직사각형 배열',
  'commandGuide.ARRAYRECT.syntax':
    '객체를 선택한 다음 ARRAYRECT 행,열,행 간격,열 간격을 입력합니다.',
  'commandGuide.ARRAYRECT.description': '선택 항목을 행과 열의 격자로 복사합니다.',
  'commandGuide.ARRAYPOLAR.name': '원형 배열',
  'commandGuide.ARRAYPOLAR.syntax': '객체 선택 → ARRAYPOLAR 항목 수[,채울 각도] → 중심점 클릭.',
  'commandGuide.ARRAYPOLAR.description': '선택 항목을 중심점 주위로 균등하게 복사하고 회전합니다.',
  'commandGuide.DIVIDE.name': '등분할',
  'commandGuide.DIVIDE.syntax': '선을 선택한 다음 DIVIDE 세그먼트 수를 입력합니다.',
  'commandGuide.DIVIDE.description':
    '선택한 각 객체를 같은 길이로 나누는 점 표식을 배치합니다.',
  'commandGuide.NGON.name': '정다각형',
  'commandGuide.NGON.syntax':
    'NGON [변의 수] → 중심 클릭 → 반지름 클릭; I 또는 C로 내접/외접을 전환합니다.',
  'commandGuide.NGON.description': '변의 길이가 같은 닫힌 다각형을 그립니다.',
  'commandGuide.ANGLE.name': '각도',
  'commandGuide.ANGLE.syntax': '첫 번째 선을 선택한 다음 두 번째 선을 선택합니다.',
  'commandGuide.ANGLE.description': '두 선 사이의 각도와 보각을 표시합니다.',
  'commandGuide.ID.name': '점 좌표',
  'commandGuide.ID.syntax': '점을 클릭합니다. 객체 스냅이 적용됩니다.',
  'commandGuide.ID.description': '선택한 점의 도면 X, Y 좌표를 표시합니다.',
  'modifyTool.error.closed':
    '여기서는 닫힌 도형을 지원하지 않습니다. 열린 선 또는 폴리선을 선택하세요.',
  'modifyTool.error.degenerate': '선택한 객체에 사용할 수 있는 길이가 없습니다.',
  'modifyTool.error.noBoundary': '그 끝 너머에 경계 모서리가 없습니다.',
  'modifyTool.error.parallel': '선이 평행하여 만날 수 없습니다.',
  'modifyTool.error.radiusTooLarge': '이 선들에 비해 반지름이 너무 큽니다.',
  'modifyTool.error.distanceTooLarge': '모따기 거리가 선보다 깁니다.',
  'modifyTool.error.notEndSegment': '폴리선의 첫 번째 또는 마지막 세그먼트를 선택하세요.',
  'modifyTool.error.atEnd': '끝이 아닌 객체 내부의 점을 선택하세요.',
  'modifyTool.error.nothingLeft': '객체가 남지 않게 됩니다.',
  'modifyTool.error.tooShort': '객체 길이가 0보다 짧아집니다.',
  'modifyTool.error.invalid': '값이 올바르지 않습니다.',
  'modifyTool.error.sameObject': '서로 다른 두 객체를 선택하세요.',
  'modifyTool.error.noObject': '그 위치에서 선, 폴리선, 호 또는 원을 찾지 못했습니다.',
  'modifyTool.error.noSelection': '먼저 객체를 선택하세요.',
  'modifyTool.error.locked': '이 도면은 읽기 전용입니다.',
  'modifyTool.extend.pick':
    'EXTEND: 선 또는 폴리선의 끝 근처를 클릭해 다음 경계까지 연장 · Esc로 종료',
  'modifyTool.extend.done': 'EXTEND: {{distance}}만큼 연장됨 · 다른 끝을 선택하거나 Esc를 누르세요',
  'modifyTool.fillet.first': 'FILLET (반지름 {{radius}}): 첫 번째 선을 선택하거나 반지름 입력',
  'modifyTool.fillet.second': 'FILLET (반지름 {{radius}}): 두 번째 선 선택',
  'modifyTool.fillet.done':
    'FILLET: 완료 (반지름 {{radius}}) · 다음 첫 번째 선을 선택하거나 Esc를 누르세요',
  'modifyTool.chamfer.first':
    'CHAMFER (거리 {{first}}, {{second}}): 첫 번째 선을 선택하거나 거리[,거리] 입력',
  'modifyTool.chamfer.second': 'CHAMFER (거리 {{first}}, {{second}}): 두 번째 선 선택',
  'modifyTool.chamfer.done': 'CHAMFER: 완료 · 다음 첫 번째 선을 선택하거나 Esc를 누르세요',
  'modifyTool.break.first': 'BREAK: 첫 번째 끊기 점에서 객체 선택',
  'modifyTool.break.second': 'BREAK: 두 번째 끊기 점 지정',
  'modifyTool.break.done': 'BREAK: 완료 · 다음 객체를 선택하거나 Esc를 누르세요',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT: 객체를 나눌 점 클릭',
  'modifyTool.breakAtPoint.done':
    'BREAKATPOINT: {{count}}개 부분으로 나뉨 · 다른 점을 클릭하거나 Esc를 누르세요',
  'modifyTool.lengthen.delta': 'LENGTHEN: 길이 변화량 입력 (음수는 짧게)',
  'modifyTool.lengthen.pick':
    'LENGTHEN ({{delta}}): 변경할 끝 근처 클릭 · 새 값 입력 · Esc로 종료',
  'modifyTool.lengthen.done':
    'LENGTHEN: 새 길이 {{length}} · 다른 끝을 선택하거나 Esc를 누르세요',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR: 항목 수[,채울 각도] 입력',
  'modifyTool.arrayPolar.center': 'ARRAYPOLAR ({{count}}개 항목, {{angle}}°): 중심점 클릭',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR: 객체 {{count}}개 생성됨',
  'modifyTool.ngon.center':
    '정다각형 {{sides}}변 ({{mode}}): 중심 클릭 · 변의 수 입력 · I/C로 내접/외접 전환',
  'modifyTool.ngon.radius': '정다각형 {{sides}}변 ({{mode}}): 반지름 점 클릭',
  'modifyTool.ngon.inscribed': '내접',
  'modifyTool.ngon.circumscribed': '외접',
  'modifyTool.angle.first': 'ANGLE: 첫 번째 선 선택',
  'modifyTool.angle.second': 'ANGLE: 두 번째 선 선택',
  'modifyTool.angle.result': 'ANGLE: {{degrees}}° (보각 {{supplement}}°)',
  'modifyTool.id.pick': 'ID: 좌표를 볼 점 클릭 · Esc로 종료',
  'modifyTool.id.result': 'ID: X = {{x}}  Y = {{y}}',
  'modifyTool.join.none': 'JOIN: 선택한 끝이 맞닿지 않아 결합하지 않았습니다.',
  'modifyTool.join.done': 'JOIN: 객체 {{sources}}개를 폴리선 {{count}}개로 결합함',
  'modifyTool.divide.count': 'DIVIDE: 선을 선택한 다음 DIVIDE와 세그먼트 수(2–1000)를 입력하세요',
  'modifyTool.divide.done': 'DIVIDE: 점 표식 {{count}}개 배치됨',
  'modifyTool.arrayRect.usage':
    'ARRAYRECT: 객체를 선택한 다음 행,열,행 간격,열 간격을 입력하세요',
  'modifyTool.arrayRect.done': 'ARRAYRECT: 객체 {{count}}개 생성됨',
};

const ja: DrawingToolDictionary = {
  'drawMenu.modify': '修正',
  'commandGuide.EXTEND.name': '延長',
  'commandGuide.EXTEND.syntax':
    'EXTEND を実行し、延長する各線分またはポリラインの端点付近をクリックします。',
  'commandGuide.EXTEND.description':
    '開いた線分やポリラインを、選択した端点の先にある次の境界エッジまで延ばします。',
  'commandGuide.FILLET.name': 'フィレット',
  'commandGuide.FILLET.syntax':
    'FILLET [半径] → 1 本目の線 → 2 本目の線。半径はいつでも入力できます。半径 0 で角を尖らせます。',
  'commandGuide.FILLET.description':
    '2 本の線をトリムまたは延長して交わらせ、角を接する円弧で丸めます。',
  'commandGuide.CHAMFER.name': '面取り',
  'commandGuide.CHAMFER.syntax': 'CHAMFER [距離[,距離]] → 1 本目の線 → 2 本目の線。',
  'commandGuide.CHAMFER.description':
    '2 本の線をトリムまたは延長し、角を直線セグメントで面取りします。',
  'commandGuide.BREAK.name': '部分削除',
  'commandGuide.BREAK.syntax':
    '1 つ目の切断点でオブジェクトをクリックし、続いて 2 つ目の点をクリックします。',
  'commandGuide.BREAK.description':
    '線分、ポリライン、円弧、円の 2 点間の部分を削除します。',
  'commandGuide.BREAKATPOINT.name': '点で分割',
  'commandGuide.BREAKATPOINT.syntax':
    '線分、ポリライン、円弧、円の分割する点をクリックします。',
  'commandGuide.BREAKATPOINT.description': '長さを失わずに 1 つのオブジェクトを 2 つに分割します。',
  'commandGuide.JOIN.name': '結合',
  'commandGuide.JOIN.syntax': '端点が接する線分とポリラインを選択し、JOIN を実行します。',
  'commandGuide.JOIN.description':
    'つながった線を 1 本のポリラインにまとめ、端点が一致すれば閉じます。',
  'commandGuide.LENGTHEN.name': '長さ変更',
  'commandGuide.LENGTHEN.syntax':
    'LENGTHEN [増分] → 変更する端点付近をクリック。負の増分で短くなります。',
  'commandGuide.LENGTHEN.description': '選択した端点で線分やポリラインの長さを変更します。',
  'commandGuide.ARRAYRECT.name': '矩形状配列複写',
  'commandGuide.ARRAYRECT.syntax':
    'オブジェクトを選択し、ARRAYRECT 行数,列数,行間隔,列間隔 を入力します。',
  'commandGuide.ARRAYRECT.description': '選択を行と列のグリッド状に複写します。',
  'commandGuide.ARRAYPOLAR.name': '円形状配列複写',
  'commandGuide.ARRAYPOLAR.syntax':
    'オブジェクトを選択 → ARRAYPOLAR 個数[,角度] → 中心点をクリック。',
  'commandGuide.ARRAYPOLAR.description': '選択を中心点の周りに均等に複写・回転します。',
  'commandGuide.DIVIDE.name': '等分割',
  'commandGuide.DIVIDE.syntax': '線を選択し、DIVIDE 分割数 を入力します。',
  'commandGuide.DIVIDE.description':
    '選択した各オブジェクトを等しい長さに分ける点マーカーを配置します。',
  'commandGuide.NGON.name': '正多角形',
  'commandGuide.NGON.syntax':
    'NGON [辺の数] → 中心をクリック → 半径をクリック。I または C で内接/外接を切り替えます。',
  'commandGuide.NGON.description': '辺の長さが等しい閉じた多角形を作図します。',
  'commandGuide.ANGLE.name': '角度',
  'commandGuide.ANGLE.syntax': '1 本目の線を選択し、続いて 2 本目の線を選択します。',
  'commandGuide.ANGLE.description': '2 本の線のなす角度とその補角を表示します。',
  'commandGuide.ID.name': '点の座標',
  'commandGuide.ID.syntax': '点をクリックします。オブジェクトスナップが有効です。',
  'commandGuide.ID.description': '選択した点の図面 X、Y 座標を表示します。',
  'modifyTool.error.closed':
    'ここでは閉じた図形は使えません。開いた線分またはポリラインを選択してください。',
  'modifyTool.error.degenerate': '選択したオブジェクトに有効な長さがありません。',
  'modifyTool.error.noBoundary': 'その端点の先に境界エッジがありません。',
  'modifyTool.error.parallel': '線が平行なため交わりません。',
  'modifyTool.error.radiusTooLarge': 'これらの線に対して半径が大きすぎます。',
  'modifyTool.error.distanceTooLarge': '面取り距離が線より長くなっています。',
  'modifyTool.error.notEndSegment': 'ポリラインの最初または最後のセグメントを選択してください。',
  'modifyTool.error.atEnd': '端点ではなくオブジェクト内部の点を選択してください。',
  'modifyTool.error.nothingLeft': 'オブジェクトが何も残りません。',
  'modifyTool.error.tooShort': 'オブジェクトの長さが 0 未満になります。',
  'modifyTool.error.invalid': '値が正しくありません。',
  'modifyTool.error.sameObject': '異なる 2 つのオブジェクトを選択してください。',
  'modifyTool.error.noObject': 'そこに線分、ポリライン、円弧、円が見つかりません。',
  'modifyTool.error.noSelection': '先にオブジェクトを選択してください。',
  'modifyTool.error.locked': 'この図面は読み取り専用です。',
  'modifyTool.extend.pick':
    'EXTEND: 線分やポリラインの端点付近をクリックして次の境界まで延長 · Esc で終了',
  'modifyTool.extend.done': 'EXTEND: {{distance}} 延長しました · 別の端点を選択するか Esc を押します',
  'modifyTool.fillet.first': 'FILLET (半径 {{radius}}): 1 本目の線を選択するか半径を入力',
  'modifyTool.fillet.second': 'FILLET (半径 {{radius}}): 2 本目の線を選択',
  'modifyTool.fillet.done':
    'FILLET: 完了 (半径 {{radius}}) · 次の 1 本目の線を選択するか Esc を押します',
  'modifyTool.chamfer.first':
    'CHAMFER (距離 {{first}}, {{second}}): 1 本目の線を選択するか 距離[,距離] を入力',
  'modifyTool.chamfer.second': 'CHAMFER (距離 {{first}}, {{second}}): 2 本目の線を選択',
  'modifyTool.chamfer.done': 'CHAMFER: 完了 · 次の 1 本目の線を選択するか Esc を押します',
  'modifyTool.break.first': 'BREAK: 1 つ目の切断点でオブジェクトを選択',
  'modifyTool.break.second': 'BREAK: 2 つ目の切断点を指定',
  'modifyTool.break.done': 'BREAK: 完了 · 次のオブジェクトを選択するか Esc を押します',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT: オブジェクトを分割する点をクリック',
  'modifyTool.breakAtPoint.done':
    'BREAKATPOINT: {{count}} 個に分割しました · 別の点をクリックするか Esc を押します',
  'modifyTool.lengthen.delta': 'LENGTHEN: 長さの増分を入力 (負の値で短縮)',
  'modifyTool.lengthen.pick':
    'LENGTHEN ({{delta}}): 変更する端点付近をクリック · 新しい値を入力 · Esc で終了',
  'modifyTool.lengthen.done':
    'LENGTHEN: 新しい長さ {{length}} · 別の端点を選択するか Esc を押します',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR: 個数[,角度] を入力',
  'modifyTool.arrayPolar.center': 'ARRAYPOLAR ({{count}} 個, {{angle}}°): 中心点をクリック',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR: {{count}} 個のオブジェクトを作成しました',
  'modifyTool.ngon.center':
    '正多角形 {{sides}} 辺 ({{mode}}): 中心をクリック · 辺の数を入力 · I/C で内接/外接を切り替え',
  'modifyTool.ngon.radius': '正多角形 {{sides}} 辺 ({{mode}}): 半径の点をクリック',
  'modifyTool.ngon.inscribed': '内接',
  'modifyTool.ngon.circumscribed': '外接',
  'modifyTool.angle.first': 'ANGLE: 1 本目の線を選択',
  'modifyTool.angle.second': 'ANGLE: 2 本目の線を選択',
  'modifyTool.angle.result': 'ANGLE: {{degrees}}° (補角 {{supplement}}°)',
  'modifyTool.id.pick': 'ID: 点をクリックして座標を表示 · Esc で終了',
  'modifyTool.id.result': 'ID: X = {{x}}  Y = {{y}}',
  'modifyTool.join.none': 'JOIN: 選択した端点が接していないため、結合しませんでした。',
  'modifyTool.join.done':
    'JOIN: {{sources}} 個のオブジェクトを {{count}} 本のポリラインに結合しました',
  'modifyTool.divide.count': 'DIVIDE: 線を選択し、DIVIDE と分割数 (2–1000) を入力してください',
  'modifyTool.divide.done': 'DIVIDE: 点マーカーを {{count}} 個配置しました',
  'modifyTool.arrayRect.usage':
    'ARRAYRECT: オブジェクトを選択し、行数,列数,行間隔,列間隔 を入力してください',
  'modifyTool.arrayRect.done': 'ARRAYRECT: {{count}} 個のオブジェクトを作成しました',
};

const zh: DrawingToolDictionary = {
  'drawMenu.modify': '修改',
  'commandGuide.EXTEND.name': '延伸',
  'commandGuide.EXTEND.syntax': '运行 EXTEND，然后在要延伸的每条直线或多段线的端点附近单击。',
  'commandGuide.EXTEND.description': '将开放的直线或多段线延伸到所选端点之外的下一条边界边。',
  'commandGuide.FILLET.name': '圆角',
  'commandGuide.FILLET.syntax':
    'FILLET [半径] → 第一条线 → 第二条线；可随时输入半径。半径为 0 时生成尖角。',
  'commandGuide.FILLET.description': '修剪或延伸两条线使其相交，并用相切圆弧将拐角倒圆。',
  'commandGuide.CHAMFER.name': '倒角',
  'commandGuide.CHAMFER.syntax': 'CHAMFER [距离[,距离]] → 第一条线 → 第二条线。',
  'commandGuide.CHAMFER.description': '修剪或延伸两条线，并用一条直线段将拐角倒角。',
  'commandGuide.BREAK.name': '打断',
  'commandGuide.BREAK.syntax': '在第一个打断点处单击对象，然后单击第二个点。',
  'commandGuide.BREAK.description': '删除直线、多段线、圆弧或圆在两点之间的部分。',
  'commandGuide.BREAKATPOINT.name': '打断于点',
  'commandGuide.BREAKATPOINT.syntax': '在直线、多段线、圆弧或圆上单击要拆分的点。',
  'commandGuide.BREAKATPOINT.description': '将一个对象拆分为两个，不删除任何长度。',
  'commandGuide.JOIN.name': '合并',
  'commandGuide.JOIN.syntax': '选择端点相接的直线和多段线，然后运行 JOIN。',
  'commandGuide.JOIN.description': '将相连的线条合并为一条多段线，首尾相接时自动闭合。',
  'commandGuide.LENGTHEN.name': '拉长',
  'commandGuide.LENGTHEN.syntax': 'LENGTHEN [增量] → 在要修改的端点附近单击；负增量会缩短。',
  'commandGuide.LENGTHEN.description': '在所选端点处更改直线或多段线的长度。',
  'commandGuide.ARRAYRECT.name': '矩形阵列',
  'commandGuide.ARRAYRECT.syntax': '选择对象，然后输入 ARRAYRECT 行数,列数,行间距,列间距。',
  'commandGuide.ARRAYRECT.description': '将选择集复制为由行和列组成的网格。',
  'commandGuide.ARRAYPOLAR.name': '环形阵列',
  'commandGuide.ARRAYPOLAR.syntax': '选择对象 → ARRAYPOLAR 项目数[,填充角度] → 单击中心点。',
  'commandGuide.ARRAYPOLAR.description': '围绕中心点均匀地复制并旋转选择集。',
  'commandGuide.DIVIDE.name': '定数等分',
  'commandGuide.DIVIDE.syntax': '选择线条，然后输入 DIVIDE 线段数目。',
  'commandGuide.DIVIDE.description': '放置点标记，将每个选定对象分成等长的若干段。',
  'commandGuide.NGON.name': '正多边形',
  'commandGuide.NGON.syntax': 'NGON [边数] → 单击中心 → 单击半径；I 或 C 切换内接/外切。',
  'commandGuide.NGON.description': '绘制各边相等的闭合多边形。',
  'commandGuide.ANGLE.name': '角度',
  'commandGuide.ANGLE.syntax': '选择第一条线，然后选择第二条线。',
  'commandGuide.ANGLE.description': '显示两条线之间的角度及其补角。',
  'commandGuide.ID.name': '点坐标',
  'commandGuide.ID.syntax': '单击点；对象捕捉有效。',
  'commandGuide.ID.description': '显示所选点在图纸中的 X 和 Y 坐标。',
  'modifyTool.error.closed': '此处不支持闭合图形；请选择开放的直线或多段线。',
  'modifyTool.error.degenerate': '所选对象没有可用的长度。',
  'modifyTool.error.noBoundary': '该端点之外没有边界边。',
  'modifyTool.error.parallel': '两条线平行，无法相交。',
  'modifyTool.error.radiusTooLarge': '对这两条线来说半径过大。',
  'modifyTool.error.distanceTooLarge': '倒角距离比直线还长。',
  'modifyTool.error.notEndSegment': '请选择多段线的第一段或最后一段。',
  'modifyTool.error.atEnd': '请选择对象内部的点，而不是端点。',
  'modifyTool.error.nothingLeft': '对象将不会剩下任何部分。',
  'modifyTool.error.tooShort': '对象的长度将小于零。',
  'modifyTool.error.invalid': '该值无效。',
  'modifyTool.error.sameObject': '请选择两个不同的对象。',
  'modifyTool.error.noObject': '该处未找到直线、多段线、圆弧或圆。',
  'modifyTool.error.noSelection': '请先选择对象。',
  'modifyTool.error.locked': '此图纸为只读。',
  'modifyTool.extend.pick': 'EXTEND：在直线或多段线的端点附近单击，延伸到下一条边界 · 按 Esc 退出',
  'modifyTool.extend.done': 'EXTEND：已延伸 {{distance}} · 选择另一个端点或按 Esc',
  'modifyTool.fillet.first': 'FILLET（半径 {{radius}}）：选择第一条线或输入半径',
  'modifyTool.fillet.second': 'FILLET（半径 {{radius}}）：选择第二条线',
  'modifyTool.fillet.done': 'FILLET：完成（半径 {{radius}}）· 选择下一组的第一条线或按 Esc',
  'modifyTool.chamfer.first':
    'CHAMFER（距离 {{first}}, {{second}}）：选择第一条线或输入 距离[,距离]',
  'modifyTool.chamfer.second': 'CHAMFER（距离 {{first}}, {{second}}）：选择第二条线',
  'modifyTool.chamfer.done': 'CHAMFER：完成 · 选择下一组的第一条线或按 Esc',
  'modifyTool.break.first': 'BREAK：在第一个打断点处选择对象',
  'modifyTool.break.second': 'BREAK：指定第二个打断点',
  'modifyTool.break.done': 'BREAK：完成 · 选择下一个对象或按 Esc',
  'modifyTool.breakAtPoint.pick': 'BREAKATPOINT：单击要拆分对象的点',
  'modifyTool.breakAtPoint.done': 'BREAKATPOINT：已拆分为 {{count}} 部分 · 单击另一个点或按 Esc',
  'modifyTool.lengthen.delta': 'LENGTHEN：输入长度增量（负值为缩短）',
  'modifyTool.lengthen.pick': 'LENGTHEN（{{delta}}）：在要修改的端点附近单击 · 输入新值 · 按 Esc 退出',
  'modifyTool.lengthen.done': 'LENGTHEN：新长度 {{length}} · 选择另一个端点或按 Esc',
  'modifyTool.arrayPolar.count': 'ARRAYPOLAR：输入项目数[,填充角度]',
  'modifyTool.arrayPolar.center': 'ARRAYPOLAR（{{count}} 项，{{angle}}°）：单击中心点',
  'modifyTool.arrayPolar.done': 'ARRAYPOLAR：已创建 {{count}} 个对象',
  'modifyTool.ngon.center':
    '正多边形 {{sides}} 条边（{{mode}}）：单击中心 · 输入边数 · I/C 切换内接/外切',
  'modifyTool.ngon.radius': '正多边形 {{sides}} 条边（{{mode}}）：单击半径点',
  'modifyTool.ngon.inscribed': '内接',
  'modifyTool.ngon.circumscribed': '外切',
  'modifyTool.angle.first': 'ANGLE：选择第一条线',
  'modifyTool.angle.second': 'ANGLE：选择第二条线',
  'modifyTool.angle.result': 'ANGLE：{{degrees}}°（补角 {{supplement}}°）',
  'modifyTool.id.pick': 'ID：单击一个点以显示其坐标 · 按 Esc 退出',
  'modifyTool.id.result': 'ID：X = {{x}}  Y = {{y}}',
  'modifyTool.join.none': 'JOIN：所选端点没有相接，未合并任何对象。',
  'modifyTool.join.done': 'JOIN：已将 {{sources}} 个对象合并为 {{count}} 条多段线',
  'modifyTool.divide.count': 'DIVIDE：选择线条，然后输入 DIVIDE 和线段数目（2–1000）',
  'modifyTool.divide.done': 'DIVIDE：已放置 {{count}} 个点标记',
  'modifyTool.arrayRect.usage': 'ARRAYRECT：选择对象，然后输入 行数,列数,行间距,列间距',
  'modifyTool.arrayRect.done': 'ARRAYRECT：已创建 {{count}} 个对象',
};

export const drawingToolTranslations: Record<string, DrawingToolDictionary> = {
  en,
  'en-AU': enAU,
  vi,
  fr,
  de,
  hi,
  ko,
  ja,
  zh,
};
