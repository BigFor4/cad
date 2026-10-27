import * as THREE from '../Three/build/three.module.js';
import { createView } from './threejsview.mjs';
import { resolveDrawingFontFamily, getDrawingFontCss } from '../Three/js/TextFontFamilies.mjs';
import { richTextToMText } from '../Three/js/DrawingRichText.mjs';
import { prepareTextFrameRenderer, renderTextFrame } from '../Three/js/DrawingTextFrameRenderer.mjs';

export function canExplodeDrawingObject(object) {
  const data=object?.userData;
  if (!data || data.locked || data.layerLocked || data.cadDisplayOnly) return false;
  if (data.drawType==='drawing-group') return object.children.length>0;
  if (data.cadText) return data.cadText.geometry?.kind==='MTEXT' && data.cadTextLayout?.lines?.length>1 && data.cadText.textFormat!=='unsupported';
  return data.drawType==='text' && (data.richText?.paragraphs?.length>1 || data.textFrameLineCount>1);
}

// The converter has already flattened native INSERTs, including their resolved
// transforms and ByBlock colors. Split MTEXT at its supplied layout baselines,
// rather than estimating line positions from the raw control string.
export async function explodeDrawingText(source) {
  if(source.userData.cadText) return splitPacketText(source);
  await prepareTextFrameRenderer(source);
  const result=renderTextFrame(source), rows=new Map();
  result.visual.children.forEach((glyph,index)=>{
    const line=result.lines[index],key=(line.point.z+(source.userData.richTextLayout?0:line.height*.1)).toFixed(7);
    if(!rows.has(key))rows.set(key,[]);
    rows.get(key).push({glyph,line});
  });
  source.updateWorldMatrix(true,false);
  return [...rows.values()].map(row=>{
    const object=new THREE.Group(),data=source.userData;
    for(const {glyph} of row)object.add(glyph);
    object.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(object),runs=row.map(({line})=>({text:line.text,fontFamily:line.fontFamily,textSize:line.height,color:line.textColor,bold:line.fontWeight==='bold',italic:line.fontStyle==='italic',underline:line.fontUnderline}));
    object.userData={...data,handle:undefined,nativeTextSourceHandle:undefined,entityType:'MTEXT',drawType:'text',odaEditorCreated:true,nativeMTextSplit:true,nativeTextWrapping:true,richTextLayout:undefined,nativeTextPropertyEdits:{attachment:1},richText:{version:1,paragraphs:[{align:'left',lineSpacing:1.25,runs}]},text:runs.map(r=>r.text).join(''),editData:{type:'textBox',points:[new THREE.Vector3(bounds.min.x,0,bounds.min.z),new THREE.Vector3(bounds.max.x,0,bounds.max.z)]}};
    object.userData.drawingEntityId='entity:'+object.uuid;
    object.name=object.userData.text;object.applyMatrix4(source.matrixWorld);return object;
  });
}
function splitPacketText(source) {
  const data=source.userData,cad=data.cadText,layout=data.cadTextLayout;
  source.updateWorldMatrix(true,false);
  return layout.lines.filter(line=>line.length).map((line,index)=>{
    const first=line[0],last=line.at(-1),height=Math.max(...line.map(c=>c.height)),minY=Math.min(...line.map(c=>c.y-c.fontSize*.3)),maxY=Math.max(...line.map(c=>c.y))+height;
    const runs=line.map(c=>({text:c.char,fontFamily:resolveDrawingFontFamily(c.family),textSize:c.height,bold:c.bold,italic:c.italic,color:'#'+(c.rgb??cad.style?.resolvedRgb??cad.style?.rgb??0xffffff).toString(16).padStart(6,'0')}));
    const id=source.uuid+':line:'+index,text=line.map(c=>c.char).join('');
    const geometry={...cad.geometry,kind:'MTEXT',text:richTextToMText({version:1,paragraphs:[{align:'left',runs}]},height).replace(/^\\pxql;/,''),height,rectangleWidth:last.x+last.advance-first.x,attachment:1,insertion:[first.x,maxY,0],alignmentPoint:[first.x,maxY,0]};
    // Local glyph coordinates remain untouched. The export frame starts at the
    // line's top left, so move each glyph into that same frame for round trips.
    const shifted=line.map(c=>({...c,x:c.x-first.x,y:c.y-maxY}));
    const entity={...cad,id,handle:id,instancePath:[],geometry:{...geometry,insertion:[0,0,0],alignmentPoint:[0,0,0]},displayText:text,textFormat:'rich',textIssues:[]};
    const item={entityId:id,layerId:data.cadLayerId,visible:source.visible,geometry:entity.geometry,matrix:[1,0,0,first.x,0,1,0,maxY,0,0,1,0,0,0,0,1],style:data.cadOriginalStyle||cad.style||{},displayText:text,textFormat:'rich',textIssues:[],layout:{...layout,lines:[shifted],inkBounds:[0,minY-maxY,geometry.rectangleWidth,0]}};
    const root=createView({manifest:{coordinates:{origin:[0,0,0]},scene:{entities:[entity],layers:[]},objects:[],texts:[item]}},THREE,{fontFamily:family=>getDrawingFontCss(resolveDrawingFontFamily(family))});
    const object=root.children[0];root.remove(object);object.applyMatrix4(source.matrixWorld);
    object.userData={...object.userData,text:geometry.text,textSize:height,fontFamily:resolveDrawingFontFamily(first.family),odaDrawingRole:'text',entityType:'MTEXT',drawingEntityId:id,handle:id,cadInstancePath:[],cadTextLayout:item.layout};
    object.name=text;return object;
  });
}
