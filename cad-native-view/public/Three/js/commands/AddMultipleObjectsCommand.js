import { Command } from '../Command.js';
import { ObjectLoader } from '../../build/three.module.js';

class AddMultipleObjectsCommand extends Command {

	constructor( editor, objects = [] ) {

		super( editor );

		this.type = 'AddMultipleObjectsCommand';
		this.name = `Add ${ objects.length } objects`;
		this.objects = objects;

	}

	updateScene( callback ) {

		const previousState = this.editor.signals.sceneGraphChanged.active;
		this.editor.signals.sceneGraphChanged.active = false;
		callback();
		this.editor.signals.sceneGraphChanged.active = previousState;
		if ( this.editor.signals.sceneGraphChanged.active ) this.editor.signals.sceneGraphChanged.dispatch();

	}

	execute() {

		this.updateScene( () => {
			for ( const object of this.objects ) this.editor.addObject( object );
		} );

	}

	undo() {

		this.updateScene( () => {
			// One child-list rewrite per parent instead of an indexOf+splice per copy.
			if ( this.editor.removeObjects ) this.editor.removeObjects( this.objects );
			else for ( const object of this.objects ) this.editor.removeObject( object );
		} );

	}

	toJSON() {

		const output = super.toJSON( this );
		output.objects = this.objects.map( object => object.toJSON() );
		return output;

	}

	fromJSON( json ) {

		super.fromJSON( json );
		this.objects = json.objects.map( data => {
			const existing = this.editor.objectByUuid( data.object.uuid );
			return existing || new ObjectLoader().parse( data );
		} );

	}

}

export { AddMultipleObjectsCommand };
