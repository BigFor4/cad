import { Command } from '../Command.js';

class SetOdaObjectRotationCommand extends Command {

	constructor( editor, object, rotationY ) {
		super( editor );
		this.type = 'SetOdaObjectRotationCommand';
		this.name = 'Set Object Rotation';
		this.updatable = true;
		this.object = object;
		this.oldRotationY = object?.rotation?.y || 0;
		this.newRotationY = Number.isFinite( rotationY ) ? rotationY : this.oldRotationY;
	}

	apply( rotationY ) {
		this.object.rotation.y = rotationY;
		this.object.updateMatrixWorld( true );
		this.object.odaMergedRecord?.updateTransform?.();
		this.editor.signals.objectChanged.dispatch( this.object );
	}

	execute() { this.apply( this.newRotationY ); }

	undo() { this.apply( this.oldRotationY ); }

	update( command ) { this.newRotationY = command.newRotationY; }

	toJSON() {
		const output = super.toJSON( this );
		output.objectUuid = this.object.uuid;
		output.oldRotationY = this.oldRotationY;
		output.newRotationY = this.newRotationY;
		return output;
	}

	fromJSON( json ) {
		super.fromJSON( json );
		this.object = this.editor.objectByUuid( json.objectUuid );
		this.oldRotationY = json.oldRotationY;
		this.newRotationY = json.newRotationY;
	}

}

export { SetOdaObjectRotationCommand };
