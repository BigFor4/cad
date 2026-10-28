import { Matrix4, Quaternion, Vector3 } from '../build/three.module.js'
import {parseNativeMText} from './DrawingMTextParser.mjs'
import {richTextValue,plainRichText} from './DrawingRichText.mjs'
import { getNativeDrawingTransform } from './DrawingNativeSources.mjs'

export function resolveImportedTextDescriptor(object, native = null) {
 const data={...object?.userData,...native},cad=data.cadText
 if(cad?.geometry && !data.nativeTextSourceHandle){
  const g=cad.geometry,type=g.kind,defaults={...data,widthFactor:Number(g.widthFactor ?? (g.kind==='MTEXT'?1:cad.textStyle?.widthFactor))||1,textSize:g.height || data.textSize,textAlign:['left','center','right'][(Number(g.attachment || 1)-1)%3]}
  const raw=String(g.text || ''),parsed=type==='MTEXT'?parseNativeMText(raw,defaults):{doc:plainRichText(cad.displayText ?? raw,defaults),reason:null}
  if(data.color)for(const p of parsed.doc.paragraphs)for(const run of p.runs)run.color=data.color;
  return {sourceHandle:String(data.cadEntityId || data.handle || cad.id),entityType:type,text:richTextValue(parsed.doc),raw,
   style:{...defaults,richText:parsed.doc,nativeTextContents:raw,nativeTextWrapping:type==='MTEXT',nativeTextUnsupported:parsed.reason,
    nativeTextWidthFactor:1,nativeTextPropertyEdits:{attachment:g.attachment || 1,lineSpacingFactor:g.lineSpacingFactor || 1,...data.nativeTextPropertyEdits}},bounds:data.textBounds}
 }
 const type=String(data.entityType||'').toUpperCase()
 if(!['TEXT','MTEXT'].includes(type)||/Attribute/.test(data.dwgEntityType||'')||typeof data.text!=='string')return null
 return {sourceHandle:String(data.handle||data.dwgNativeSourceHandle||''),entityType:type,text:data.text,
  style:{...data,layerName:data.drawingLayerName||data.layerName||'0'},bounds:data.textBounds}
}
export function applyImportedTextProxyTransform (proxy, sources, rotationDegrees) {
 const native=getNativeDrawingTransform(sources)
 const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),rotationDegrees*Math.PI/180)
 if(native){
  const position=new Vector3(),quaternion=new Quaternion(),scale=new Vector3()
  native.delta.decompose(position,quaternion,scale)
  proxy.quaternion.copy(quaternion).multiply(rotation)
  proxy.scale.copy(scale)
 }else proxy.quaternion.copy(rotation)
 proxy.updateMatrixWorld(true)
 // The proxy is created at the current displayed location. Its native base
 // must precede any Move/Scale/Rotate already applied to the source cohort.
 return (native?native.delta.clone().invert():new Matrix4()).multiply(proxy.matrixWorld).toArray()
}
