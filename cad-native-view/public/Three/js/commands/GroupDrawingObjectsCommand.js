import { Command } from '../Command.js'
import { Group, Matrix4, ObjectLoader } from '../../build/three.module.js'

const snapshot=object=>{object.updateWorldMatrix(true,false);return {object,parent:object.parent,index:object.parent.children.indexOf(object),matrix:object.matrix.clone(),auto:object.matrixAutoUpdate}}
function place(object,parent,matrix,auto=true,index=parent.children.length){
 parent.add(object);matrix.decompose(object.position,object.quaternion,object.scale);object.matrix.copy(matrix)
 const composed=new Matrix4().compose(object.position,object.quaternion,object.scale)
 object.matrixAutoUpdate=auto && composed.elements.every((v,i)=>Math.abs(v-matrix.elements[i])<1e-8)
 const current=parent.children.indexOf(object);parent.children.splice(current,1);parent.children.splice(Math.min(index,parent.children.length),0,object)
 object.updateWorldMatrix(false,true)
}
export class GroupDrawingObjectsCommand extends Command {
 constructor(editor,objects=[],ungroup=false){
  super(editor);this.type='GroupDrawingObjectsCommand';this.name=ungroup?'Explode group':'Group layer';this.ungroup=ungroup
  const roots=objects.filter(o=>!objects.some(other=>other!==o&&hasAncestor(o,other)))
  this.group=ungroup?roots[0]:new Group();this.group.name=this.group.name||'Group layer'
  if(!ungroup)this.group.userData={drawType:'drawing-group',entityType:'GROUP',layerName:'0',drawingLayerName:'0',drawingEntityId:`group:${this.group.uuid}`}
  this.group.updateWorldMatrix(true,true)
  this.entries=(ungroup?this.group.children:roots).map(object=>{
   const entry=snapshot(object)
   if(!ungroup&&object.userData.cadSelectionOnly&&Number.isInteger(object.userData.cadTextLabelId)){
    let owner=object.parent;while(owner&&!owner.userData.cadTextSelection)owner=owner.parent
    const promoted=owner?.userData.cadTextSelection.materialize(object)
    if(!promoted)throw Error('Text geometry is unavailable for grouping.')
    return {...entry,object:promoted,source:object}
   }
   return entry
  })
  this.parent=ungroup?this.group.parent:editor.scene;this.index=ungroup?this.parent.children.indexOf(this.group):this.parent.children.length
  this.worlds=this.entries.map(e=>{const object=e.source||e.object;object.updateWorldMatrix(true,false);return object.matrixWorld.clone()})
 }
 grouped(){
  if(!this.group.parent)this.editor.addObject(this.group,this.parent,this.index)
  this.group.updateWorldMatrix(true,false);const inverse=this.group.matrixWorld.clone().invert()
  this.entries.forEach((entry,i)=>place(entry.object,this.group,inverse.clone().multiply(this.worlds[i]),entry.auto))
  this.editor.signals.selectionSetRequested.dispatch([this.group])
 }
 separated(){
  if(this.ungroup){
   this.parent.updateWorldMatrix(true,false);const inverse=this.parent.matrixWorld.clone().invert()
   this.entries.forEach((entry,i)=>place(entry.object,this.parent,inverse.clone().multiply(this.worlds[i]),entry.auto,this.index+i))
  }else{
   for(const entry of this.entries.slice().sort((a,b)=>a.index-b.index))if(entry.source)entry.object.removeFromParent();else place(entry.object,entry.parent,entry.matrix,entry.auto,entry.index)
  }
  this.editor.removeObject(this.group);this.editor.signals.selectionSetRequested.dispatch(this.entries.map(e=>e.source||e.object))
 }
 apply(grouped){
  const signal=this.editor.signals.sceneGraphChanged,active=signal.active;signal.active=false
  try{if(grouped)this.grouped();else this.separated()}finally{signal.active=active;if(active)signal.dispatch(this)}
 }
 execute(){this.apply(!this.ungroup)}
 undo(){this.apply(this.ungroup)}
 toJSON(){return {...super.toJSON(),ungroup:this.ungroup,group:this.group.toJSON(),parentUuid:this.parent.uuid,index:this.index,entries:this.entries.map(e=>({uuid:e.object.uuid,parentUuid:e.parent.uuid,index:e.index,matrix:e.matrix.toArray(),auto:e.auto})),worlds:this.worlds.map(m=>m.toArray())}}
 fromJSON(json){super.fromJSON(json);this.ungroup=json.ungroup;this.group=this.editor.objectByUuid(json.group.object.uuid)||new ObjectLoader().parse(json.group);this.parent=this.editor.objectByUuid(json.parentUuid)||this.editor.scene;this.index=json.index;this.entries=json.entries.map(e=>({...e,object:this.editor.objectByUuid(e.uuid)||this.group.getObjectByProperty('uuid',e.uuid),parent:this.editor.objectByUuid(e.parentUuid)||this.editor.scene,matrix:new Matrix4().fromArray(e.matrix)}));this.worlds=json.worlds.map(m=>new Matrix4().fromArray(m))}
}
function hasAncestor(object,parent){for(let p=object.parent;p;p=p.parent)if(p===parent)return true;return false}
