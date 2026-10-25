import { Command } from '../Command.js';
import { SetDrawingVisibilityCommand } from './SetDrawingVisibilityCommand.js';
import { geometryEditVisual } from '../DrawingGeometryVisual.mjs';
import { ObjectLoader } from '../../build/three.module.js';

// Keep the old native fragments and GPU membership intact for Undo. A single
// replacement owns the edited native handle, avoiding original+preview export.
export class SetDrawingGeometryCommand extends Command {
  constructor(editor, sources = [], geometry = null) {
    super(editor);this.type='SetDrawingGeometryCommand';this.name='Edit native geometry';this.updatable=false;
    this.sources=sources;this.geometry=geometry;
    this.parents=sources.map(object=>({parent:object.parent,index:object.parent?.children.indexOf(object)}));
    this.visibility=new SetDrawingVisibilityCommand(editor,sources.map(object=>({object,before:object.odaMergedRecord?.visible ?? object.visible,after:false})));
    this.visual=sources.length&&geometry?geometryEditVisual(sources[0],geometry):null;
  }
  execute() {
    this.visibility.execute();for(const source of this.sources)source.parent?.remove(source);
    this.editor.addObject(this.visual);this.editor.signals.selectionSetRequested.dispatch([this.visual]);
    this.editor.signals.sceneGraphChanged.dispatch();
  }
  undo() {
    this.visual.parent?.remove(this.visual);
    this.sources.forEach((source,i)=>{const {parent,index}=this.parents[i];parent.add(source);parent.children.splice(parent.children.indexOf(source),1);parent.children.splice(index,0,source)});
    this.visibility.undo();this.editor.signals.selectionSetRequested.dispatch(this.sources);this.editor.signals.sceneGraphChanged.dispatch();
  }
  toJSON() {
    return {...super.toJSON(),geometry:this.geometry,visual:this.visual.toJSON(),sources:this.sources.map((source,i)=>({object:source.toJSON(),parentUuid:this.parents[i].parent.uuid,index:this.parents[i].index,visible:this.visibility.entries[i].before}))};
  }
  fromJSON(json) {
    super.fromJSON(json);const loader=new ObjectLoader();this.geometry=json.geometry;
    this.sources=json.sources.map(entry=>{
      const source=this.editor.objectByUuid(entry.object.object.uuid)||loader.parse(entry.object);
      // Restored histories have no process-local GPU/native snapshot. Retain an
      // explicit original parameter patch so Undo also exports the native type.
      if(source.userData.drawingDescriptor&&!source.odaNativeSourceGroup)source.userData.drawingGeometryEdit={handle:source.userData.drawingDescriptor.source.handle,geometry:source.userData.drawingDescriptor.geometry};
      return source;
    });
    this.parents=json.sources.map(entry=>({parent:this.editor.objectByUuid(entry.parentUuid)||this.editor.scene,index:entry.index}));
    this.visual=this.editor.objectByUuid(json.visual.object.uuid)||loader.parse(json.visual);
    this.visibility=new SetDrawingVisibilityCommand(this.editor,this.sources.map((object,i)=>({object,before:json.sources[i].visible,after:false})));
  }
}
