import { UIPanel, UIRow, UIButton } from './libs/ui.js';

function DrawingToolbar( editor ) {

	const container = new UIPanel();
	container.setId( 'drawing-toolbar' );
	for ( const eventName of [ 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick' ] ) {
		container.dom.addEventListener( eventName, ( event ) => event.stopPropagation() );
	}

	const tools = [
		[ 'Select', 'select' ],
		[ 'Line', 'line' ],
		[ 'Box', 'box' ],
		[ 'Polygon', 'polygon' ],
		[ 'Pencil', 'pencil' ],
		[ 'Circle', 'circle' ],
		[ 'Text', 'text' ],
		[ 'Measure', 'measure' ]
	];
	const transformTools = [
		[ 'translate', 'images/translate.svg' ],
		[ 'rotate', 'images/rotate.svg' ],
		[ 'scale', 'images/scale.svg' ]
	];
	const transformButtons = [];
	const backToFiles = new UIRow();
	backToFiles.setClass( 'drawing-action drawing-back' );
	backToFiles.setTextContent( 'Back to files' );
	backToFiles.onClick( () => editor.requestBackToFiles() );
	container.add( backToFiles );

	for ( const [ mode, iconPath ] of transformTools ) {

		const transform = new UIButton();
		transform.dom.className = 'drawing-transform';
		const icon = document.createElement( 'img' );
		icon.src = iconPath;
		icon.title = mode;
		transform.dom.appendChild( icon );
		transform.onClick( () => editor.signals.transformModeChanged.dispatch( mode ) );
		container.add( transform );
		transformButtons.push( [ mode, transform ] );

	}

	editor.signals.transformModeChanged.add( mode => {

		for ( const [ buttonMode, button ] of transformButtons ) {
			button.dom.classList.toggle( 'selected', buttonMode === mode );
		}

	} );

	const actions = new UIPanel();
	actions.setClass( 'drawing-actions' );
	const save = new UIRow();
	save.setClass( 'drawing-action drawing-save' );
	save.setTextContent( 'Save' );
	save.onClick( () => editor.signals.drawingSaveRequested.dispatch() );
	const cancel = new UIRow();
	cancel.setClass( 'drawing-action drawing-cancel' );
	cancel.setTextContent( 'Cancel' );
	cancel.onClick( () => editor.signals.drawingCancelRequested.dispatch() );
	actions.add( save, cancel );

	for ( const [ label, mode ] of tools ) {

		const tool = new UIRow();
		tool.setClass( 'drawing-tool' );
		tool.setTextContent( label );
		tool.onClick( function () {

			editor.setDrawingMode( mode );

		} );
		container.add( tool );

	}

	editor.signals.drawingModeChanged.add( function ( mode ) {

		for ( const tool of container.dom.children ) tool.classList.remove( 'active' );
		const index = tools.findIndex( ( entry ) => entry[ 1 ] === mode );
		if ( index !== - 1 ) container.dom.children[ index ].classList.add( 'active' );
		actions.setDisplay( mode !== 'select' && mode !== 'measure' ? '' : 'none' );

	} );

	container.dom.children[ 0 ].classList.add( 'active' );
	actions.setDisplay( 'none' );
	container.add( actions );

	return container;

}

export { DrawingToolbar };
