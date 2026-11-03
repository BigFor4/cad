import { Command } from '../Command.js';

/**
 * @param editor Editor
 * @param cmdArray array containing command objects
 * @constructor
 */
class MultiCmdsCommand extends Command {

	constructor( editor, cmdArray ) {

		super( editor );

		this.type = 'MultiCmdsCommand';
		this.name = 'Multiple Changes';

		this.cmdArray = ( cmdArray !== undefined ) ? cmdArray : [];

	}

	// A batch made only of appearance edits (e.g. recolor) moves no geometry, so
	// snap indexes listening to sceneGraphChanged can skip their rebuild.
	get snapNeutral() {
		return this.cmdArray.length > 0 && this.cmdArray.every( command => command.snapNeutral === true );
	}

	execute() {
		this.runBatch( false );
	}

	undo() {
		this.runBatch( true );
	}

	runBatch( undo ) {
		const editor = this.editor;
		const graphActive = editor.signals.sceneGraphChanged.active;
		const selected = editor.selected;
		editor.signals.sceneGraphChanged.active = false;
		if ( this.snapIndexUpdate ) editor.beginTextSnapBatch?.();
		editor.selectionBatchDepth = ( editor.selectionBatchDepth || 0 ) + 1;
		try {
			for ( let i = 0; i < this.cmdArray.length; i ++ ) {
				const command = this.cmdArray[ undo ? this.cmdArray.length - 1 - i : i ];
				if ( undo ) command.undo(); else command.execute();
			}
		} finally {
			editor.selectionBatchDepth --;
			editor.signals.sceneGraphChanged.active = graphActive;
			// Undo may restore hundreds of sources. Rebuild selection contours and
			// persist the final selection once, after the hierarchy is complete.
			if ( ! editor.selectionBatchDepth ) {
				const finalSelection = editor.selected;
				editor.selected = selected;
				editor.select( finalSelection );
			}
			if ( this.snapIndexUpdate ) editor.endTextSnapBatch?.( this.snapIndexUpdate );
			if ( graphActive ) {
				if ( this.snapIndexUpdate || this.snapNeutral ) editor.signals.sceneGraphChanged.dispatch( this );
				else editor.signals.sceneGraphChanged.dispatch();
			}
		}
	}

	toJSON() {

		const output = super.toJSON( this );

		const cmds = [];
		for ( let i = 0; i < this.cmdArray.length; i ++ ) {

			cmds.push( this.cmdArray[ i ].toJSON() );

		}

		output.cmds = cmds;

		return output;

	}

	fromJSON( json ) {

		super.fromJSON( json );

		const cmds = json.cmds;
		for ( let i = 0; i < cmds.length; i ++ ) {

			const cmd = new window[ cmds[ i ].type ]();	// creates a new object of type "json.type"
			cmd.fromJSON( cmds[ i ] );
			this.cmdArray.push( cmd );

		}

	}

}

export { MultiCmdsCommand };
