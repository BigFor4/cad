import {Matrix4,Vector3} from '../build/three.module.js'
export function createTransformSession({mode,targets}) {
 const members=new Set(targets),unique=[...members]
 // Set lookup: Array#includes per ancestor was quadratic for bulk selections.
 const roots=unique.filter(o=>{for(let p=o.parent;p;p=p.parent)if(members.has(p))return false;return true})
 const capture=o=>({position:o.position.clone(),quaternion:o.quaternion.clone(),scale:o.scale.clone()})
 const snapshots=roots.map(object=>{object.updateWorldMatrix(true,false);return {object,before:capture(object),world:object.matrixWorld.clone()}})
 let base=null
 const apply=(o,s)=>{o.position.copy(s.position);o.quaternion.copy(s.quaternion);o.scale.copy(s.scale);o.updateMatrixWorld(true)}
 return {
  targets:roots,
  setBasePoint(point){if(!point||![point.x,point.y,point.z].every(Number.isFinite))return false;base=point.clone();return true},
  preview({target,factor,angleDegrees}){
   if(!base)return false
   const delta=new Matrix4()
   if(mode==='move'){
    if(!target || ![target.x,target.y,target.z].every(Number.isFinite))return false
    const d=target.clone().sub(base);delta.makeTranslation(d.x,d.y,d.z)
   }else{
    const transform=new Matrix4()
    if(mode==='scale'){if(!Number.isFinite(factor)||factor<=0)return false;transform.makeScale(factor,factor,factor)}
    else {if(!Number.isFinite(angleDegrees))return false;transform.makeRotationY(angleDegrees*Math.PI/180)}
    delta.makeTranslation(base.x,base.y,base.z).multiply(transform).multiply(new Matrix4().makeTranslation(-base.x,-base.y,-base.z))
   }
   const inverses=new Map()
   for(const {object,world} of snapshots){
    const matrix=delta.clone().multiply(world)
    if(object.parent){
     let inverse=inverses.get(object.parent)
     if(!inverse){object.parent.updateWorldMatrix(true,false);inverse=object.parent.matrixWorld.clone().invert();inverses.set(object.parent,inverse)}
     matrix.premultiply(inverse)
    }
    matrix.decompose(object.position,object.quaternion,object.scale);object.updateMatrixWorld(true)
   }
   return true
  },
  commit(){return snapshots.map(({object,before})=>({object,before,after:capture(object)}))},
  cancel(){for(const {object,before} of snapshots)apply(object,before)}
 }
}
