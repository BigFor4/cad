import {Command} from '../Command.js';
import {Vector3,Quaternion} from '../../build/three.module.js';
class SetDrawingTransformCommand extends Command {
 constructor(editor,entries=[]){super(editor);this.type='SetDrawingTransformCommand';this.name='Transform drawing';this.entries=entries;this.updatable=false;}
 apply(key){
  for(const {object,[key]:state} of this.entries){object.position.copy(state.position);object.quaternion.copy(state.quaternion);object.scale.copy(state.scale);object.updateMatrixWorld(true);}
  const objects=this.entries.map(e=>e.object);
  this.editor.signals.objectsChanged.dispatch(objects,this);
  if(objects.length)this.editor.signals.objectChanged.dispatch(objects[0],this);
  this.editor.signals.sceneGraphChanged.dispatch(this);
 }
 execute(){this.apply('after');}
 undo(){this.apply('before');}
 toJSON(){return {...super.toJSON(),entries:this.entries.map(({object,before,after})=>({uuid:object.uuid,...Object.fromEntries(Object.entries({before,after}).map(([k,v])=>[k,{position:v.position.toArray(),quaternion:v.quaternion.toArray(),scale:v.scale.toArray()}]))}))};}
 fromJSON(json){super.fromJSON(json);this.entries=json.entries.map(({uuid,before,after})=>({object:this.editor.objectByUuid(uuid),...Object.fromEntries(Object.entries({before,after}).map(([k,v])=>[k,{position:new Vector3().fromArray(v.position),quaternion:new Quaternion().fromArray(v.quaternion),scale:new Vector3().fromArray(v.scale)}]))}));}
}
export {SetDrawingTransformCommand};
