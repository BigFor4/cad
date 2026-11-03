import { Command } from '../Command.js';
import { ObjectLoader } from '../../build/three.module.js';

// Removes many objects as one history step. Unlike a MultiCmdsCommand of
// RemoveObjectCommands it rewrites each parent's child list once (linear time
// for bulk erase/cut) and undo restores the exact original sibling order.
class RemoveObjectsCommand extends Command {

	constructor( editor, objects = [] ) {

		super( editor );

		this.type = 'RemoveObjectsCommand';
		this.name = `Remove ${ objects.length } objects`;
		this.objects = [ ...new Set( objects ) ];
		this.records = null;

	}

	execute() {

		const records = this.editor.removeObjects( this.objects );
		// Redo after undo keeps the recorded indices of the first removal.
		if ( ! this.records || records.length ) this.records = records;
		this.editor.deselect();

	}

	undo() {

		this.editor.addObjects( this.records || [] );
		const first = this.objects.find( object => object.parent );
		if ( first ) this.editor.select( first );

	}

	toJSON() {

		const output = super.toJSON( this );
		output.objects = this.objects.map( object => object.toJSON() );
		output.records = ( this.records || [] ).map( record => ( { uuid: record.object.uuid, parentUuid: record.parent.uuid, index: record.index } ) );
		return output;

	}

	fromJSON( json ) {

		super.fromJSON( json );
		const loader = new ObjectLoader();
		this.objects = json.objects.map( data => this.editor.objectByUuid( data.object.uuid ) || loader.parse( data ) );
		const byUuid = new Map( this.objects.map( object => [ object.uuid, object ] ) );
		this.records = ( json.records || [] ).map( record => ( {
			object: byUuid.get( record.uuid ),
			parent: this.editor.objectByUuid( record.parentUuid ) || this.editor.scene,
			index: record.index
		} ) ).filter( record => record.object );

	}

}

export { RemoveObjectsCommand };
