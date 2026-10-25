import {cloneDrawingGeometry,editDrawingGeometry} from './DrawingGeometryEdit.mjs'

export function createEntityEditSession ({descriptor,adapter}) {
  const before=cloneDrawingGeometry(descriptor.geometry),snapshot=adapter.capture()
  let after=before,active=true
  return {
    preview(change){
      if(!active)return false
      const next=editDrawingGeometry(before,change)
      adapter.applyGeometry(next,{preview:true});after=next;return true
    },
    commit(){
      if(!active)return null
      active=false;adapter.restore(snapshot)
      return JSON.stringify(before)===JSON.stringify(after)?null:{source:descriptor.source,before,after:cloneDrawingGeometry(after)}
    },
    cancel(){if(active){active=false;adapter.restore(snapshot)}}
  }
}
