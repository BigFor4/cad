import { Command } from '../Command.js';
import { Euler, Vector3 } from '../../build/three.module.js';

class SetMultipleTransformCommand extends Command {

	constructor( editor, mode, entries ) {

		super( editor );

		this.type = 'SetMultipleTransformCommand';
		this.name = `Set ${ mode } for multiple objects`;
		this.mode = mode;
		this.entries = entries;

	}

	apply( values ) {

		const previousState = this.editor.signals.objectChanged.active;
		this.editor.signals.objectChanged.active = false;

		for ( const entry of this.entries ) {
			if ( this.mode === 'translate' ) entry.object.position.copy( values ? entry.newValue : entry.oldValue );
			if ( this.mode === 'rotate' ) entry.object.rotation.copy( values ? entry.newValue : entry.oldValue );
			if ( this.mode === 'scale' ) entry.object.scale.copy( values ? entry.newValue : entry.oldValue );
			entry.object.updateMatrixWorld( true );
		}

		this.editor.signals.objectChanged.active = previousState;
		if ( this.entries.length > 0 ) this.editor.signals.objectsChanged?.dispatch?.( this.entries.map( entry => entry.object ) );
		if ( this.editor.signals.objectChanged.active && this.entries.length > 0 ) this.editor.signals.objectChanged.dispatch( this.entries[ 0 ].object );

	}

	execute() {

		this.apply( true );

	}

	undo() {

		this.apply( false );

	}

	toJSON() {

		const output = super.toJSON( this );
		output.mode = this.mode;
		output.entries = this.entries.map( entry => ( {
			objectUuid: entry.object.uuid,
			oldValue: entry.oldValue.toArray(),
			newValue: entry.newValue.toArray()
		} ) );
		return output;

	}

	fromJSON( json ) {

		super.fromJSON( json );
		this.mode = json.mode;
		this.entries = json.entries.map( entry => ( {
			object: this.editor.objectByUuid( entry.objectUuid ),
			oldValue: this.mode === 'rotate' ? new Euler().fromArray( entry.oldValue ) : new Vector3().fromArray( entry.oldValue ),
			newValue: this.mode === 'rotate' ? new Euler().fromArray( entry.newValue ) : new Vector3().fromArray( entry.newValue )
		} ) );

	}

}

export { SetMultipleTransformCommand };
