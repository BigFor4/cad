import {getExplicitDrawingLayerName} from './DrawingLayerMetadata.mjs'
import {TEXT_FONT_FAMILIES} from './TextFontFamilies.mjs'
import {loadDrawingOutlineFont} from './DrawingPdfText.mjs'
import {drawingCadFontHeight} from './DrawingNativeTextMetrics.mjs'

export const isAuthoredText = object => Boolean(object?.userData?.editData?.type==='textBox' && typeof object.userData.text==='string' && !object.userData.nativeTextSourceHandle && !object.userData.dwgNativeSourceHandle && !object.userData.handle)
export function syncAuthoredTextDefaults(data) {
 if(data.nativeTextSourceHandle)return
 const run=data.richText?.paragraphs?.flatMap(p=>p.runs).find(r=>r.text)
 if(!run)return
 Object.assign(data,{textSize:run.textSize,fontFamily:run.fontFamily,textColor:run.color,
  fontWeight:run.bold?'bold':'normal',fontStyle:run.italic?'italic':'normal',fontUnderline:Boolean(run.underline)})
}
export async function prepareAuthoredTextProperties(object) {
 const data=object.userData,font=await loadDrawingOutlineFont(data)
 if(!getExplicitDrawingLayerName(object))data.layerName=data.drawingLayerName='0'
 data.authoredTextCapScale=drawingCadFontHeight(font)
 return authoredTextProperties(object)
}
export function authoredTextAttachment(data) {
 return Number(data.nativeTextPropertyEdits?.attachment) || ({left:1,center:2,right:3}[data.richText?.paragraphs?.[0]?.align || data.textAlign] || 1)
}
export function authoredTextProperties(object) {
 const data=object.userData,p=data.editData.points,cap=data.authoredTextCapScale || 1,height=data.textSize*cap,spacing=data.richText?.paragraphs?.[0]?.lineSpacing || 1.25,attachment=authoredTextAttachment(data)
 const choices=Array.from({length:9},(_,i)=>({value:i+1,label:['Top','Middle','Bottom'][Math.floor(i/3)]+' '+['left','center','right'][i%3]}))
 const row=(label,key,value,editor=null,options=null,reason='')=>({label,nativeKey:key,value:options?.find(o=>String(o.value)===String(value))?.label ?? value,nativeValue:value,editor,options,editable:Boolean(editor),readOnly:!editor,supported:Boolean(editor),reason})
 const unsupported='This setting is not supported for newly drawn text.'
 return {entityType:'MTEXT',properties:[
  row('Contents','contents',data.text,'text'),
  row('Style','styleName',data.fontFamily || 'Arial','select',TEXT_FONT_FAMILIES.map(value=>({value,label:value}))),
  row('Annotative','annotative','No',null,null,unsupported),
  row('Justify','attachment',attachment,'select',choices),
  row('Direction','direction','By style',null,null,unsupported),
  row('Text height','textHeight',height,'number'),
  row('Rotation','rotation',object.rotation.y*180/Math.PI,'number'),
  row('Line space factor','lineSpacingFactor',spacing*3/(5*cap),'number'),
  row('Line space distance','lineSpacingDistance',data.textSize*spacing,'number'),
  row('Line space style','lineSpacingStyle','At least',null,null,unsupported),
  row('Background mask','backgroundMask','No',null,null,unsupported),
  row('Defined width','width',Math.abs(p[1].x-p[0].x),'number'),
  row('Defined height','definedHeight',Math.abs(p[1].z-p[0].z),null,null,'The frame height follows the resize grips.'),
  row('Columns','columnType','None',null,null,unsupported),
  row('Text frame','textFrame','No',null,null,unsupported)
 ]}
}
