import { SetValueCommand } from './SetValueCommand.js';
import { Vector3 } from '../../build/three.module.js';

function restoreTextData( data ) {
	const point = value => new Vector3( value.x, value.y || 0, value.z );
	return {
		...data,
		editData: { ...data.editData, points: data.editData.points.map( point ) },
		dxfTextLines: data.dxfTextLines?.map( line => ( { ...line, point: point( line.point ) } ) )
	};
}

class SetDrawingTextCommand extends SetValueCommand {
	constructor( editor, object, before, after ) {
		super( editor, object, 'userData', after );
		this.type = 'SetDrawingTextCommand';
		this.name = 'Edit text';
		this.updatable = false;
		this.oldValue = before;
	}

	apply( data ) {
		this.object.userData = restoreTextData( data );
		this.object.name = data.text;
		this.editor.signals.drawingAppearanceChanged.dispatch( this.object, {
			...data, color: data.textColor, opacity: data.textOpacity, forceTextLayout: true
		} );
		this.editor.signals.objectChanged.dispatch( this.object, this );
		this.editor.signals.sceneGraphChanged.dispatch( this );
	}

	execute() { this.apply( this.newValue ); }
	undo() { this.apply( this.oldValue ); }
}

export { SetDrawingTextCommand };
