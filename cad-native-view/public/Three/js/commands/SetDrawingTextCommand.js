import { SetValueCommand } from './SetValueCommand.js';
import { Vector3, ObjectLoader, Group } from '../../build/three.module.js';

function restoreTextData( data ) {
	const point = value => new Vector3( value.x, value.y || 0, value.z );
	return {
		...data,
		editData: { ...data.editData, points: data.editData.points.map( point ) },
		dxfTextLines: data.dxfTextLines?.map( line => ( { ...line, point: point( line.point ) } ) )
	};
}

class SetDrawingTextCommand extends SetValueCommand {
	constructor( editor, object, before, after, visual = null, beforeVisual = null ) {
		super( editor, object, 'userData', after );
		this.type = 'SetDrawingTextCommand';
		this.name = 'Edit text';
		this.updatable = false;
		this.oldValue = before;
		if (visual) {
			this.beforeVisual = new Group();
			for (const child of (beforeVisual || object).children) this.beforeVisual.add(child.clone(true));
			visual.updateMatrixWorld(true);this.beforeVisual.updateMatrixWorld(true);
			this.afterVisual = visual;
		}
	}

	apply( data, visual ) {
		this.object.userData = restoreTextData( data );
		this.object.name = data.text;
		if (visual) {
			this.object.clear(); for (const child of visual.children) this.object.add(child.clone(true));
		} else this.editor.signals.drawingAppearanceChanged.dispatch( this.object, {
			...data, color: data.textColor, opacity: data.textOpacity, forceTextLayout: true
		} );
		this.editor.signals.objectChanged.dispatch( this.object, this );
		this.editor.signals.sceneGraphChanged.dispatch( this );
	}

	execute() { this.apply( this.newValue, this.afterVisual ); }
	undo() { this.apply( this.oldValue, this.beforeVisual ); }
	toJSON() { return {...super.toJSON(),beforeVisual:this.beforeVisual?.toJSON(),afterVisual:this.afterVisual?.toJSON()}; }
	fromJSON(json) { super.fromJSON(json); const loader=new ObjectLoader(); if(json.beforeVisual)this.beforeVisual=loader.parse(json.beforeVisual);if(json.afterVisual)this.afterVisual=loader.parse(json.afterVisual); }
}

export { SetDrawingTextCommand };
