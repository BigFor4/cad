// Vector glyph triangles and their true contours are compiled by the converter.
// One row is one editable entity; no bitmap, canvas, or font tessellation here.
export function createVectorTextObjects(item,entity,decoded,THREE,baseColor,displayColor) {
 const readOnly=Boolean(decoded.manifest.largeDisplay||decoded.manifest.scene.source?.largeDetailTile);
 const metrics=layout=>readOnly&&layout?Object.fromEntries(Object.entries(layout).filter(([key])=>key!=='lines')):layout;
 const result=[],parts=new Map((item.preparedParts || []).map(part=>[part.index,part]));
 for(const row of item.vectorRows || []){
  const part=parts.get(row.index),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(decoded.values(row.positions),3));
  geometry.setAttribute('cadTextContourPosition',new THREE.BufferAttribute(decoded.values(row.contours),3));
  const materials=[],palette=new Map();
  for(const group of row.groups){
   const color=displayColor(group.rgb ?? baseColor);let index=palette.get(color);
   if(index===undefined){index=materials.length;palette.set(color,index);materials.push(new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));}
   geometry.addGroup(group.start,group.count,index);
  }
  const object=new THREE.Mesh(geometry,materials.length===1?materials[0]:materials);
  const id=part?item.entityId+':line:'+row.index:item.entityId,handle=part?String(entity?.handle || item.entityId)+':line:'+row.index:entity?.handle;
  const native=part?.geometry || {...item.geometry,insertion:[0,0,0],alignmentPoint:[0,0,0],horizontalAlign:0,verticalAlign:0,normal:[0,0,1],xAxis:[1,0,0],rotation:0};
  const cad={...entity,id,handle,geometry:native,nativeType:part?'MTEXT':item.geometry.kind,displayText:part?.displayText ?? item.displayText,textFormat:part?'rich':item.textFormat,textIssues:part?[]:item.textIssues,...(part?{parentTextEntityId:item.entityId}:{})};
  object.userData={cadLayerId:item.layerId,cadEntityId:id,drawingEntityId:id,handle,entityType:cad.nativeType,odaDrawingRole:'text',cadTextVector:true,cadText:cad,cadTextLayout:metrics(part?.layout || item.layout),cadDecoration:!!item.decoration,
   cadOriginalDisplayColor:materials[0].color.getHex(),cadOriginalStyle:item.style,cadSourceColor:'#'+baseColor.toString(16).padStart(6,'0'),text:cad.displayText};
  // Rows are display fragments of one native entity. Keep its original frame
  // for export rather than writing the whole MTEXT once at every row origin.
  if(entity?.geometry&&!item.decoration)object.userData.cadExportText=entity;
  if(part)object.userData.cadTreePath=[...(entity?.instancePath || []),'MTEXT:'+String(entity?.handle || item.entityId)];
  geometry.computeBoundingBox();object.userData.cadTextFrameBounds={left:geometry.boundingBox.min.x,top:geometry.boundingBox.max.y};
  const transpose=m=>Array.from({length:16},(_,i)=>m[(i%4)*4+Math.floor(i/4)]),origin=decoded.manifest.coordinates.origin;
  const matrix=new THREE.Matrix4().fromArray(transpose(item.matrix));matrix.premultiply(new THREE.Matrix4().makeTranslation(-origin[0],-origin[1],-origin[2]));matrix.multiply(new THREE.Matrix4().makeTranslation(row.origin[0],row.origin[1],0));
  object.applyMatrix4(matrix);object.visible=item.visible;object.name=part?part.displayText:item.entityId+':text';result.push(object);
 }
 return result;
}
