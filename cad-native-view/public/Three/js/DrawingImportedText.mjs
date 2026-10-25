import { Matrix4, Quaternion, Vector3 } from '../build/three.module.js'
import { getNativeDrawingTransform } from './DrawingNativeSources.mjs'

export function resolveImportedTextDescriptor(object, native = null) {
 const data={...object?.userData,...native},type=String(data.entityType||'').toUpperCase()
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
