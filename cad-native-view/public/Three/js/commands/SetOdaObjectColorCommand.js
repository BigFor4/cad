import { Command } from '../Command.js';
import { getDrawingObjectColor, setDrawingObjectColor } from '../DrawingObjectColor.mjs';

class SetOdaObjectColorCommand extends Command {

	constructor(editor, object, color, oldColor) {
		super(editor);
		this.type = 'SetOdaObjectColorCommand';
		this.name = 'Set Object Color';
		this.objects = Array.isArray(object) ? object : [object];
		this.object = this.objects[0];
		this.oldColors = this.objects.map((object, index) => (Array.isArray(oldColor) ? oldColor[index] : oldColor) || getDrawingObjectColor(object));
		this.oldColor = this.oldColors[0];
		this.newColor = color;
		// Color never moves geometry: listeners may keep their snap indexes.
		this.snapNeutral = true;
        this.appearance=[];
        for(const root of this.objects)root.traverse(object=>this.appearance.push({object,material:object.material,fields:Object.fromEntries(['color','lineColor','textColor','opacity','textOpacity','richText'].map(k=>[k,object.userData[k]]))}));
	}

	apply(color) {
		this.objects.forEach((object, index) => {
			setDrawingObjectColor(object, Array.isArray(color) ? color[index] : color);
			this.editor.signals.objectChanged.dispatch(object, this);
		});
	}

	execute() { this.apply(this.newColor); }

	undo() {
        if(!this.appearance)return this.apply(this.oldColors);
        for(const state of this.appearance){state.object.material=state.material;for(const [key,value] of Object.entries(state.fields)){if(value===undefined)delete state.object.userData[key];else state.object.userData[key]=value;}this.editor.signals.objectChanged.dispatch(state.object, this);}
    }

	toJSON() {
		const output = super.toJSON(this);
		output.objectUuid = this.object.uuid;
		output.objectUuids = this.objects.map(object => object.uuid);
		output.oldColors = this.oldColors;
		output.oldColor = this.oldColor;
		output.newColor = this.newColor;
		return output;
	}

	fromJSON(json) {
		super.fromJSON(json);
		this.object = this.editor.objectByUuid(json.objectUuid);
		this.objects = (json.objectUuids || [json.objectUuid]).map(uuid => this.editor.objectByUuid(uuid));
		this.oldColors = json.oldColors || this.objects.map(() => json.oldColor);
		this.oldColor = json.oldColor;
		this.newColor = json.newColor;
	}

}

export { SetOdaObjectColorCommand };
