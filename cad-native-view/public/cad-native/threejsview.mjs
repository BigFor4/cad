import {createVectorTextObjects} from './vector-text.mjs';
import {createPacketTextPart} from './packet-text-parts.mjs';
import {parseNativeMText} from '../Three/js/DrawingMTextParser.mjs';
import { richTextValue } from '../Three/js/DrawingRichText.mjs';
import { richTextToMText } from '../Three/js/DrawingRichText.mjs';
import { attachTextSelection } from './persistent-text-selection.mjs';
// Original adapter; the host supplies its own Three.js runtime. No CAD SDK imports.
import {attachStroke} from './stroke-display.mjs';
const magic='CADVIEW1';
export async function unpackView(buffer) {
  if(new TextDecoder().decode(new Uint8Array(buffer,0,Math.min(8,buffer.byteLength)))!=='CADVIEWZ')return buffer;
  if(buffer.byteLength<12||buffer.byteLength>128*1024*1024)throw Error('Invalid compressed view size');
  const expected=new DataView(buffer).getUint32(8,true);if(expected>512*1024*1024)throw Error('View expansion limit');
  // The expanded size is known: fill one allocation, discard each stream chunk.
  // Retaining chunks plus concatenating them doubled every large drawing.
  const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(buffer,12));controller.close();}});
  const reader=stream.pipeThrough(new DecompressionStream('gzip')).getReader();
  const result=new Uint8Array(expected);let size=0;
  try {while(true){const {done,value}=await reader.read();if(done)break;if(size+value.length>expected)throw Error('View expansion limit');result.set(value,size);size+=value.length;}}
  catch(error){await reader.cancel().catch(()=>{});throw error;}
  if(size!==expected)throw Error('View expansion length mismatch');return result.buffer;
}
export function decodeView(buffer) {
  if (!(buffer instanceof ArrayBuffer)||buffer.byteLength<12||buffer.byteLength>512*1024*1024)throw Error('Invalid CADVIEW size');
  if(new TextDecoder().decode(new Uint8Array(buffer,0,8))!==magic)throw Error('Invalid CADVIEW header');
  const n=new DataView(buffer).getUint32(8,true),offset=12+Math.ceil(n/4)*4;
  if(n>96*1024*1024||offset>buffer.byteLength)throw Error('Invalid CADVIEW manifest bounds');
  const manifest=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,12,n)));
  if(manifest.schemaVersion!=='threejsview-v1')throw Error('Unsupported view schema');
  function values(d){const sizes={Float32Array:4,Float64Array:8,Uint32Array:4,Uint16Array:2};const size=sizes[d.type];if(!size||!Number.isSafeInteger(d.offset)||!Number.isSafeInteger(d.length)||d.offset<0||d.length<0||d.length>6000000||(offset+d.offset)%size||offset+d.offset+d.length*size>buffer.byteLength)throw Error('Invalid view buffer range');const Type={Float32Array,Float64Array,Uint32Array,Uint16Array}[d.type];const value=new Type(buffer,offset+d.offset,d.length);if(!value.every(Number.isFinite))throw Error('Non-finite view coordinates');return value;}
  return {manifest,values,binaryLength:buffer.byteLength-offset,byteValues:d=>{if(!Number.isSafeInteger(d.offset)||!Number.isSafeInteger(d.length)||d.offset<0||d.length<0||d.offset+d.length>buffer.byteLength-offset)throw Error('Invalid color bounds');return new Uint8Array(buffer,offset+d.offset,d.length);}};
}
function transpose(m){return Array.from({length:16},(_,i)=>m[(i%4)*4+Math.floor(i/4)]);}
function rgb(style,paper=false){const value=style.resolvedRgb??style.rgb;if(Number.isFinite(value))return value&0xffffff;const aci=style.resolvedAci??style.aci??7;if(paper&&aci===7)return 0;
  const basic=[0xffffff,0xff0000,0xffff00,0x00ff00,0x00ffff,0x0000ff,0xff00ff,0xffffff,0x808080,0xc0c0c0];if(aci>=0&&aci<10)return basic[aci];
  // AutoCAD ACI table (same as the converter's SVG/PDF writers); CTB/STB is not decoded.
  if(aci>=10&&aci<250){const hue=Math.floor((aci-10)/10)/24*6,shade=(aci-10)%10,v=[1,1,.8,.8,.6,.6,.5,.5,.3,.3][shade],s=shade%2?.5:1,c=v*s,x=c*(1-Math.abs(hue%2-1)),m=v-c;const channels=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(hue)];return channels.reduce((n,k)=>(n<<8)|Math.floor((k+m)*255),0);}
  if(aci>=250&&aci<256){const gray=[51,91,132,173,214,255][aci-250];return gray*0x10101;}
  return 0xc0c0c0;
}
export function resolveStyleColor(style){return rgb(style);}
export function createView(decoded,THREE,{paper=false,fontFamily=family=>JSON.stringify(family),displayColor=color=>color}={}) {
  const {manifest,values}=decoded,root=new THREE.Group();const readOnly=Boolean(manifest.largeDisplay||manifest.scene.source?.largeDetailTile);root.name='CAD Native view';
  const origin=manifest.coordinates.origin;root.position.fromArray(origin);
  root.userData.cadCoordinates=manifest.coordinates;root.userData.cadLayers=manifest.scene.layers;root.userData.cadSnapData=manifest.snapData;
  // Block references (no display of their own) so an export can keep BLOCK/INSERT structure.
  root.userData.cadInserts=manifest.scene.inserts||manifest.scene.entities.filter(e=>['INSERT','MINSERT'].includes(e.geometry?.kind)).map(e=>({id:e.id,handle:e.handle,sourceId:e.sourceId,instancePath:e.instancePath||[],layerId:e.layerId,matrix:e.matrix,geometry:e.geometry,style:e.style,blockName:e.blockName,basePoint:e.basePoint,blockInsertUnits:e.blockInsertUnits,nativeLayerId:e.nativeLayerId}));
  root.userData.cadSource=manifest.scene.source;root.userData.cadUnits=manifest.scene.units;root.userData.cadLinetypes=manifest.scene.linetypes||[];root.userData.cadDisplay=manifest.scene.display||{};
  const entities=new Map(manifest.scene.entities.map(e=>[e.id,e]));
  const glyphs=new Map();
  for(const item of manifest.textInstances || []){
    if(!Number.isSafeInteger(item.count)||item.count<0||item.count>100000)throw Error('Invalid text instance count');
    const matrices=values(item.matrices),colors=values(item.colors);
    if(matrices.length!==item.count*16||colors.length!==item.count*3)throw Error('Invalid text instance buffers');
    const key=item.positions.offset;let geometry=glyphs.get(key);
    if(!geometry){const points=values(item.positions);if(points.length%9)throw Error('Invalid text glyph triangles');geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(points,3));glyphs.set(key,geometry);}
    const object=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}),item.count);
    object.instanceMatrix=new THREE.InstancedBufferAttribute(matrices,16);
    object.instanceColor=new THREE.InstancedBufferAttribute(colors,3);
    object.renderOrder=501;
    object.userData={cadLayerId:item.layerId,cadRole:'helper',cadPersistentText:true,cadDisplayOnly:true,locked:true};
    if(item.labelIds){const ids=values(item.labelIds);if(ids.length!==item.count||!ids.every(id=>Number.isInteger(id)&&id>=0&&id<(manifest.textLabels||[]).length))throw Error('Invalid text label identity');object.userData.cadLabelIds=ids;}
    object.name='Persistent CAD text';object.frustumCulled=false;root.add(object);
  }
  for(const item of manifest.objects){const data=values(item.positions);if(data.length%3)throw Error('Invalid position stride');const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(data,3));let object;
    if(item.kind==='IndexedMesh'){const indices=values(item.indices);if(indices.length%3||!indices.every(i=>Number.isInteger(i)&&i>=0&&i<data.length/3))throw Error('Invalid mesh indices');geometry.setIndex(new THREE.BufferAttribute(indices,1));object=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:rgb(item.style,paper),side:THREE.DoubleSide,toneMapped:false}));}
    else if(item.kind==='LineSegments')object=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:rgb(item.style,paper),toneMapped:false}));
    else if(item.kind==='Line')object=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:rgb(item.style,paper),toneMapped:false}));
    else if(item.kind==='Fill'||item.kind==='Triangles'){if(item.kind==='Fill'){const indices=[];for(let i=1;i<data.length/3-1;i++)indices.push(0,i,i+1);geometry.setIndex(indices);}else if(data.length%9)throw Error('Invalid triangle stride');object=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:rgb(item.style,paper),side:THREE.DoubleSide,toneMapped:false}));}
    else throw Error('Unsupported view primitive');
    const opacity=item.style?.opacity;if(Number.isFinite(opacity)&&opacity<1){object.material.transparent=true;object.material.opacity=Math.max(0,opacity);object.material.depthWrite=false;}
    object.name=item.id;object.visible=item.visible;object.userData.cadLayerId=item.layerId;object.userData.cadEntityId=item.entityId;
    if(item.colors){const descriptor=item.colors;if(descriptor.type!=='Uint8Array'||descriptor.length!==data.length||descriptor.offset<0||descriptor.offset+descriptor.length>decoded.binaryLength)throw Error('Invalid color buffer');const colors=decoded.byteValues(descriptor);geometry.setAttribute('color',new THREE.BufferAttribute(colors,3,true));object.material.vertexColors=true;}
    if(item.role==='overview'){object.userData.cadRole='helper';object.userData.cadTileId=item.tileId;object.userData.locked=true;}
    if(item.role==='background-mask'){
      object.renderOrder=500;object.material.depthTest=false;object.material.depthWrite=false;
      object.frustumCulled=false;
      object.userData.cadRole='helper';object.userData.cadBackgroundMask=true;object.userData.cadSelectionOnly=true;
      object.userData.cadDisplayOnly=true;object.userData.locked=true;
    }
    if(item.role==='text-frame'){
      object.renderOrder=502;object.material.depthTest=false;object.material.depthWrite=false;
      object.frustumCulled=false;
      object.userData.cadRole='helper';object.userData.cadTextFrame=true;object.userData.cadSelectionOnly=true;
      object.userData.cadDisplayOnly=true;object.userData.locked=true;
    }
    object.userData.cadOriginalDisplayColor=object.material.color.getHex();object.userData.cadOriginalStyle=item.style;object.userData.cadSourceColor='#'+rgb(item.style,paper).toString(16).padStart(6,'0');
    if(!readOnly&&!item.role&&entities.has(item.entityId)&&entities.get(item.entityId).packetGeometry!=='display-only'){object.userData.cadAnalytic=entities.get(item.entityId);object.userData.cadOriginalPositions=item.kind==='Line'||item.kind==='LineSegments'?Array.from(data):data.slice();}
    if(item.kind==='Line'||item.kind==='LineSegments')attachStroke(object,item.style,THREE);
    root.add(object);
  }
  for(const item of manifest.texts || [])if(item.vectorRows){
    const objects=createVectorTextObjects(item,entities.get(item.entityId),decoded,THREE,rgb(item.style,paper),displayColor);
    if(item.preparedParts?.length){const group=new THREE.Group();group.name='MTEXT '+String(entities.get(item.entityId)?.handle || item.entityId);group.userData={cadTextGroup:{entityId:item.entityId},drawType:'drawing-group',entityType:'GROUP',cadLayerId:item.layerId,drawingEntityId:item.entityId,handle:entities.get(item.entityId)?.handle};group.add(...objects);root.add(group);}else root.add(...objects);
  }
  if(typeof document!=='undefined')for(const item of manifest.texts||[]){if(item.vectorRows)continue;const l=item.layout,b=l.inkBounds;if(!b||b[2]<=b[0]||b[3]<=b[1])continue;const pixelScale=Math.min(64/Math.max(item.geometry.height,1e-6),4096/Math.max(b[2]-b[0],b[3]-b[1]));const padding=4;
    const canvas=document.createElement('canvas');canvas.width=Math.ceil((b[2]-b[0])*pixelScale)+padding*2;canvas.height=Math.ceil((b[3]-b[1])*pixelScale)+padding*2;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#'+displayColor(rgb(item.style,paper)).toString(16).padStart(6,'0');
    for(const line of l.lines)for(const c of line){if(c.char==='\t')continue;ctx.fillStyle='#'+displayColor(c.rgb ?? (c.colorCommand ? (c.colorCommand.kind==='c' ? ((Number(c.colorCommand.value)&255)<<16)|(Number(c.colorCommand.value)&0xff00)|((Number(c.colorCommand.value)>>>16)&255) : rgb({aci:Number(c.colorCommand.value)})) : rgb(item.style,paper))).toString(16).padStart(6,'0');ctx.save();ctx.translate((c.x-b[0])*pixelScale+padding,(b[3]-c.y)*pixelScale+padding);ctx.scale(c.widthFactor,1);ctx.font=`${c.italic?'italic ':''}${c.bold?'bold ':''}${c.fontSize*pixelScale}px ${fontFamily(c.family,c.fontHash)}`;ctx.fillText(c.char,0,0);if(c.underline)ctx.fillRect(0,c.fontSize*pixelScale*.12,c.glyphAdvance*pixelScale/Math.max(c.widthFactor,.001),Math.max(1,c.fontSize*pixelScale*.045));ctx.restore();}
    const width=canvas.width/pixelScale,height=canvas.height/pixelScale,geometry=new THREE.PlaneGeometry(width,height);geometry.translate(b[0]-padding/pixelScale+width/2,b[3]+padding/pixelScale-height/2,0);
    const texture=new THREE.CanvasTexture(canvas);const object=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:texture,transparent:true,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
    const m=new THREE.Matrix4().fromArray(transpose(item.matrix));m.premultiply(new THREE.Matrix4().makeTranslation(-origin[0],-origin[1],-origin[2]));object.applyMatrix4(m);
    object.visible=item.visible;object.name=item.entityId+':text';object.userData.cadLayerId=item.layerId;
    object.userData.cadOriginalDisplayColor=object.material.color.getHex();object.userData.cadOriginalStyle=item.style;object.userData.cadSourceColor='#'+rgb(item.style,paper).toString(16).padStart(6,'0');
    object.userData.cadDecoration=!!item.decoration;object.userData.cadEntityId=item.entityId;
    // The text frame is already in object.matrix: never apply its native
    // alignment point a second time during snapshot/export.
    object.userData.markupTextOutline=true;object.userData.cadTextLayout=l;
    object.userData.cadTextRaster={left:b[0]-padding/pixelScale,top:b[3]+padding/pixelScale,pixelScale};
    object.userData.cadText={...entities.get(item.entityId),geometry:{...item.geometry,insertion:[0,0,0],alignmentPoint:[0,0,0],normal:[0,0,1],xAxis:[1,0,0],rotation:0},displayText:item.displayText,textFormat:item.textFormat,textIssues:item.textIssues};
    if(entities.get(item.entityId)?.geometry&&!item.decoration)object.userData.cadExportText=entities.get(item.entityId);
    // Older stored packets lack displayText. Resolve logical paragraphs from
    // the source, never expose controls or turn soft wraps into hard breaks.
    const cad=object.userData.cadText;
    if(typeof cad.displayText!=='string')cad.displayText=item.geometry.kind==='MTEXT'?richTextValue(parseNativeMText(String(item.geometry.text || ''),{textSize:item.geometry.height}).doc):String(item.geometry.text || '');
    object.userData.text=cad.displayText;object.userData.cadPreparedTextParts=item.preparedParts;
    if(item.preparedParts?.length){
      const group=new THREE.Group();group.name='MTEXT '+String(cad.handle || cad.id);group.userData.cadTextGroup={entityId:cad.id,handle:cad.handle};
      for(const part of item.preparedParts)group.add(createPacketTextPart(object,part,THREE));root.add(group);
    }else root.add(object);
  }
  attachTextSelection(root,manifest,THREE);
  restoreEditorGroups(root,manifest.scene,THREE);
  root.updateMatrixWorld(true);root.traverse(object=>{if(!object.geometry)return;object.userData.cadInitialWorld=object.matrixWorld.clone();
    // First vertex as loaded: tells a later pivot rebase (geometry translated, matrix compensated) from an edit.
    const position=object.geometry.getAttribute?.('position');if(position?.count)object.userData.cadInitialVertex=[position.getX(0),position.getY(0),position.getZ(0)];});return root;
}

// Editor GROUPs are UI grouping (not blocks): rebuild the drawing-group nodes captureSnapshot
// recorded as groupIds (outermost first) so a re-imported view groups the same members.
function restoreEditorGroups(root,scene,THREE){
  const chains=new Map();for(const entity of scene.entities||[])if(Array.isArray(entity.groupIds)&&entity.groupIds.length)chains.set(entity.id,entity.groupIds.map(String));
  if(!chains.size)return;
  const names=new Map((scene.groups||[]).map(group=>[String(group.id),String(group.name||'Group layer')])),nodes=new Map();
  const node=chain=>{let parent=root;
    for(let depth=1;depth<=chain.length;depth++){const key=JSON.stringify(chain.slice(0,depth)),id=chain[depth-1];let group=nodes.get(key);
      if(!group){group=new THREE.Group();group.name=names.get(id)||'Group layer';
        group.userData={drawType:'drawing-group',entityType:'GROUP',layerName:'0',drawingLayerName:'0',drawingEntityId:id};nodes.set(key,group);parent.add(group);}
      parent=group;}
    return parent;};
  for(const object of [...root.children]){const id=object.userData.cadExportText?.id??object.userData.cadTextGroup?.entityId??object.userData.cadEntityId,chain=id&&chains.get(id);if(chain)node(chain).add(object);}
}

const strokeKeys=new Set(['lineweightCode','resolvedLineweightMm','lineweightMm','strokeWidth','linecap','linejoin','linetypeMode','linetypeHandle','resolvedLinetypeHandle','linetypeScale']);
function strokeStyle(style){return Object.fromEntries(Object.entries(style||{}).filter(([key])=>strokeKeys.has(key)));}
function drawn(object){return object.odaMergedRecord?object.odaMergedRecord.visible:object.visible;}
function inkStyle(hex){return (hex&0xffffff)===0xffffff?{aci:7,resolvedAci:7}:{rgb:hex&0xffffff};}
export function captureSnapshot(root,THREE,{includeHidden=true}={}) {
  root.updateMatrixWorld(true);const objects=[],entities=[],layers=new Map((root.userData.cadLayers||[]).map(l=>[l.id,{...l}]));
  const worldFromView=root.userData.cadCoordinates?.viewToWcs||[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const replaced=new Set(),nativeTextCohorts=new Map(),exportedText=new Set(),pathDeltas=new Map(),groups=new Map();
  // An INSERT stays a block only while every exported member moved with one rigid delta.
  const noteDelta=(path,delta)=>{for(let depth=1;depth<=(path||[]).length;depth++){const key=JSON.stringify(path.slice(0,depth)),entry=pathDeltas.get(key);
    if(!entry)pathDeltas.set(key,{delta,consistent:true});else if(entry.consistent&&!entry.delta.elements.every((v,i)=>Math.abs(v-delta.elements[i])<1e-8))entry.consistent=false;}};
  // Editor GROUPs (drawing-group nodes) are UI groups, kept apart from block structure.
  const groupIds=object=>{const ids=[];for(let p=object.parent;p;p=p.parent)if(p.userData?.drawType==='drawing-group'&&!p.userData.cadTextGroup){const id=String(p.userData.drawingEntityId||'group:'+p.uuid);ids.unshift(id);if(!groups.has(id))groups.set(id,{id,name:p.name||'Group'});}return ids;};
  root.traverse(object=>{for(const source of object.odaImportedTextEdit?.sources || [])replaced.add(source);});
  // A recolour changes ink only: keep the source lineweight/linetype. White editor
  // ink is the background-following ACI 7, not true-colour white that vanishes on paper.
  const initialMatrix=object=>{const value=object.userData.cadInitialWorld;return value?.clone?value.clone():value?.elements?new THREE.Matrix4().fromArray(value.elements):null;};
  // The editor may re-centre a picked object's pivot: geometry moves by -c and the matrix by +c.
  // The source geometry then sits at matrixWorld*T(-c); c is how far the first vertex moved.
  const rebase=object=>{const first=object.userData.cadInitialVertex,position=object.geometry?.getAttribute?.('position');
    return first&&position?.count?[first[0]-position.getX(0),first[1]-position.getY(0),first[2]-position.getZ(0)]:[0,0,0];};
  const sourceWorld=object=>{const c=rebase(object),world=object.matrixWorld.clone();return c.some(v=>v)?world.multiply(new THREE.Matrix4().makeTranslation(-c[0],-c[1],-c[2])):world;};
  const sameShape=(original,array,c)=>original?.length===array.length&&original.every((v,i)=>{const d=v-c[i%3]-array[i];return d===0||Math.abs(d)<=1e-6+2e-7*Math.abs(v);});
  const exportStyle=object=>{const currentColor=object.material?.color?.getHex?.()??0xffffff,explicit=object.userData.textColor||object.userData.lineColor,sourceStyle=object.userData.cadOriginalStyle;
    const recolor=hex=>({...strokeStyle(sourceStyle),...inkStyle(hex)});
    return explicit&&explicit!==object.userData.cadSourceColor?recolor(parseInt(explicit.replace("#",""),16)):currentColor===object.userData.cadOriginalDisplayColor?sourceStyle:recolor(currentColor);};
  const shown=object=>{let visible=drawn(object);for(let p=object.parent;p;p=p.parent)visible=visible&&p.visible;return visible;};
  // One entity may be drawn by several objects (outline, fill, wide-polyline ribbon). It is
  // exported once, as its analytic source, only while every one of those objects is unedited
  // and shares one rigid transform, ink and visibility; otherwise each object exports as drawn.
  const analyticCohorts=new Map();
  root.traverse(object=>{const analytic=object.userData?.cadAnalytic;if(!analytic||object.userData.odaMergedRender||replaced.has(object))return;
    if(object.odaMergedRecord)object.updateWorldMatrix(true,false);
    const position=object.geometry?.getAttribute?.('position'),original=object.userData.cadOriginalPositions,initial=initialMatrix(object);
    const entry=analyticCohorts.get(analytic.id)||{consistent:true};analyticCohorts.set(analytic.id,entry);
    if(!entry.consistent)return;
    if(!position||!initial||!sameShape(original,position.array,rebase(object))){entry.consistent=false;return;}
    const delta=sourceWorld(object).multiply(initial.invert()),style=JSON.stringify(exportStyle(object)),visible=shown(object);
    if(!entry.delta)Object.assign(entry,{delta,style,visible});
    else if(style!==entry.style||visible!==entry.visible||!delta.elements.every((v,i)=>Math.abs(v-entry.delta.elements[i])<1e-8))entry.consistent=false;
  });
  root.traverse(object=>{const native=object.userData.cadExportText,initial=initialMatrix(object);if(!native||!initial)return;
    const key=native.id,cohort=nativeTextCohorts.get(key)||[];cohort.push({object,native,delta:sourceWorld(object).multiply(initial.invert())});nativeTextCohorts.set(key,cohort);
  });
  root.traverse(object=>{
    if(replaced.has(object))return;
    for(let parent=object.parent;parent;parent=parent.parent)if(parent.userData.drawType==='text' && parent.userData.richText)return;
    if(object.userData.drawType==='text' && object.userData.richText && object.userData.editData?.points?.length>=2){
      const data=object.userData,points=data.editData.points,width=Math.abs(points[1].x-points[0].x),height=Number(data.textSize)||2,cap=data.nativeTextSourceHandle?1:Number(data.authoredTextCapScale)||1;
      const align=data.richText.paragraphs[0]?.align || 'left',uniform=data.richText.paragraphs.every(p=>(p.align || 'left')===align),horizontal=uniform?({left:0,center:1,right:2}[align] ?? 0):0;
      const left=Math.max(points[0].x,points[1].x),top=Math.max(points[0].z,points[1].z),padding=Number(data.richTextLayout?.padding)||0;
      const frame=new THREE.Matrix4().makeBasis(new THREE.Vector3(-1,0,0),new THREE.Vector3(0,0,1),new THREE.Vector3(0,1,0));frame.setPosition(left-padding-Math.max(.001,width-2*padding)*horizontal/2,0,top-padding);
      const wcs=new THREE.Matrix4().fromArray(transpose(worldFromView));
      let visible=object.visible;for(let parent=object.parent;parent;parent=parent.parent)visible=visible&&parent.visible;
      if(!includeHidden && !visible)return;
      const layer=String(data.cadLayerId||data.layerName||'viewport-default');if(!layers.has(layer))layers.set(layer,{id:layer,name:layer});
      let contents=richTextToMText(data.richText,height*cap,run=>data.nativeTextSourceHandle?1:data.textFontCapScales?.[JSON.stringify([run.fontFamily,Boolean(run.bold),Boolean(run.italic)])] || cap);
      // Use the converter's native attachment for uniform alignment. Preserve
      // per-paragraph controls when a document needs different alignments.
      if(uniform && align!=='justify')contents=contents.replace(/\\pxq[lcr];/g,'');
      entities.push({id:object.uuid,layerId:layer,instancePath:[],matrix:transpose(wcs.multiply(object.matrixWorld).multiply(frame).toArray()),visible,style:inkStyle(parseInt((data.textColor||'#ffffff').slice(1),16)),textStyle:{fontName:data.fontFamily||'Arial'},geometry:{kind:'MTEXT',text:contents,height:height*cap,rectangleWidth:Math.max(.001,width-2*padding),attachment:horizontal+1,insertion:[0,0,0],normal:[0,0,1],xAxis:[1,0,0],rotation:0,lineSpacingStyle:1,lineSpacingFactor:(data.richText.paragraphs[0]?.lineSpacing||1.25)*3/(5*cap)},origin:'viewport-text'});
      return;
    }
    // GPU render batches are a display cache of their hidden, still-present sources.
    if(object.userData?.odaMergedRender||object.userData?.cadDecoration||!object.geometry||(!includeHidden&&!drawn(object))||object.userData?.cadRole==='helper'||object.isTransformControls)return;
    const layer=String(object.userData.cadLayerId||'viewport-default');if(!layers.has(layer))layers.set(layer,{id:layer,name:layer});
    const visible=shown(object);
    // Batched sources skip per-frame matrix updates; resolve the current transform now.
    if(object.odaMergedRecord)object.updateWorldMatrix(true,false);
    const id=object.uuid,style=exportStyle(object);
    const wcs=new THREE.Matrix4().fromArray(transpose(worldFromView));
    const sourceText=object.userData.cadExportText,cohort=sourceText&&nativeTextCohorts.get(sourceText.id);
    if(cohort?.length&&cohort.every(entry=>!replaced.has(entry.object)&&entry.object.visible===object.visible&&entry.delta.elements.every((v,i)=>Math.abs(v-cohort[0].delta.elements[i])<1e-8)&&JSON.stringify(entry.object.userData.cadOriginalStyle)===JSON.stringify(object.userData.cadOriginalStyle)&&(!entry.object.userData.textColor||entry.object.userData.textColor===entry.object.userData.cadSourceColor)&&(!entry.object.userData.lineColor||entry.object.userData.lineColor===entry.object.userData.cadSourceColor))){
      if(!exportedText.has(sourceText.id)){
        exportedText.add(sourceText.id);
        noteDelta(sourceText.instancePath,cohort[0].delta);
        entities.push({...sourceText,layerId:layer,matrix:transpose(wcs.clone().multiply(cohort[0].delta).multiply(new THREE.Matrix4().fromArray(transpose(sourceText.matrix))).toArray()),visible,style,groupIds:groupIds(object),origin:'viewport-native-text'});
      }return;
    }
    if(object.userData.cadText){
      const textFrame=object.matrixWorld.clone(),raster=object.userData.cadTextRaster || object.userData.cadTextFrameBounds;
      if(raster){object.geometry.computeBoundingBox();const bounds=object.geometry.boundingBox;
        textFrame.multiply(new THREE.Matrix4().makeTranslation(bounds.min.x-raster.left,bounds.max.y-raster.top,0));}
      entities.push({...object.userData.cadText,layerId:layer,matrix:transpose(wcs.clone().multiply(textFrame).toArray()),visible,style,groupIds:groupIds(object),origin:'viewport-geometry-recovery'});return;}
    const position=object.geometry.getAttribute('position');if(!position)return;
    const analytic=object.userData.cadAnalytic,analyticCohort=analytic&&analyticCohorts.get(analytic.id);
    if(analyticCohort?.consistent&&analyticCohort.delta){
      if(analyticCohort.exported)return;
      analyticCohort.exported=true;
      const matrix=wcs.clone().multiply(analyticCohort.delta).multiply(new THREE.Matrix4().fromArray(transpose(analytic.matrix)));
      noteDelta(analytic.instancePath,analyticCohort.delta);
      entities.push({...analytic,layerId:layer,matrix:transpose(matrix.toArray()),visible,style,groupIds:groupIds(object),origin:'viewport-geometry-recovery'});return;
    }
    if(object.geometry.groups?.length)throw Error('Decompose material groups before snapshot; implicit layer mapping is not allowed');
    if(object.isInstancedMesh)throw Error('InstancedMesh snapshot requires explicit instance decomposition');
    const positions=[];for(let i=0;i<position.count;i++)positions.push(position.getX(i),position.getY(i),position.getZ(i));
    const indices=object.geometry.index?Array.from(object.geometry.index.array):null;
    const total=indices?.length??position.count,start=object.geometry.drawRange.start,count=Math.min(object.geometry.drawRange.count,total-start);
    objects.push({id,role:'drawing',kind:object.isMesh?'Mesh':object.isLineSegments?'LineSegments':object.isLineLoop?'LineLoop':object.isLine?'Line':object.isPoints?'Points':'unsupported',layerId:layer,visible,matrix:object.matrixWorld.toArray(),matrixStorage:'column-major',positions,indices,drawRange:{start,count},style,groupIds:groupIds(object)});
  });
  const wcs=new THREE.Matrix4().fromArray(transpose(worldFromView)),inserts=[],sources=[];
  root.traverse(object=>{if(object.userData.cadInserts)sources.push(...object.userData.cadInserts);});
  for(const insert of sources){
    const entry=pathDeltas.get(JSON.stringify([...(insert.instancePath||[]),String(insert.handle)]));
    if(!entry?.consistent||!insert.geometry)continue;
    inserts.push({...insert,matrix:transpose(wcs.clone().multiply(entry.delta).multiply(new THREE.Matrix4().fromArray(transpose(insert.matrix))).toArray())});
  }
  return {schemaVersion:'threejsview-snapshot-v1',linetypes:root.userData.cadLinetypes||[],display:root.userData.cadDisplay||{},units:root.userData.cadUnits||{unit:'drawing-unit',status:'unknown'},coordinates:{viewToWcs:worldFromView},layers:[...layers.values()],objects,entities,inserts,groups:[...groups.values()]};
}

export function createStaticSnapIndex(data) {
  const points=[];for(const e of data.entities)if(e.visible)for(const p of e.points)points.push({...p,sourceId:e.sourceId,layerId:e.layerId});
  function build(items){if(!items.length)return null;const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const p of items)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p.point[k]);max[k]=Math.max(max[k],p.point[k]);}if(items.length<=24)return{min,max,items};const axis=[0,1,2].sort((a,b)=>(max[b]-min[b])-(max[a]-min[a]))[0];items.sort((a,b)=>a.point[axis]-b.point[axis]);const mid=Math.floor(items.length/2);return{min,max,left:build(items.slice(0,mid)),right:build(items.slice(mid))};}
  const tree=build(points);
  return {query(min,max,{modes=null,layerIds=null}={}){const result=[];function visit(n){if(!n||n.min.some((v,k)=>v>max[k]||n.max[k]<min[k]))return;if(n.items){for(const p of n.items)if(p.point.every((v,k)=>v>=min[k]&&v<=max[k])&&(!modes||modes.includes(p.type))&&(!layerIds||layerIds.includes(p.layerId)))result.push(p);}else{visit(n.left);visit(n.right);}}visit(tree);return result;}};
}
