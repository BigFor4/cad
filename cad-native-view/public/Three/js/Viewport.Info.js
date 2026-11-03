import { UIPanel, UIBreak, UIText } from './libs/ui.js';

function ViewportInfo( editor ) {

	const signals = editor.signals;
	const strings = editor.strings;

	const container = new UIPanel();
	container.setId( 'info' );
	container.setPosition( 'absolute' );
	container.setRight( '12px' );
	container.setTop( 'auto' );
	container.setBottom( '8px' );
	container.setFontSize( '12px' );
	container.setColor( '#fff' );
	container.setTextTransform( 'lowercase' );

	const objectsText  = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '60px' ).setMarginRight( '6px' );
	const verticesText = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '60px' ).setMarginRight( '6px' );
	const trianglesText = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '60px' ).setMarginRight( '6px' );
	const frametimeText = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '60px' ).setMarginRight( '6px' );
	const frameCpuText = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '60px' ).setMarginRight( '6px' );
	const overlayText = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '60px' ).setMarginRight( '6px' );
	const snapText = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '60px' ).setMarginRight( '6px' );

	container.add( objectsText, new UIText( strings.getKey( 'viewport/info/objects' ) ), new UIBreak() );
	container.add( verticesText, new UIText( strings.getKey( 'viewport/info/vertices' ) ), new UIBreak() );
	container.add( trianglesText, new UIText( strings.getKey( 'viewport/info/triangles' ) ), new UIBreak() );
	container.add( frametimeText, new UIText( strings.getKey( 'viewport/info/rendertime' ) ), new UIBreak() );
	container.add( frameCpuText, new UIText( 'CPU frame' ), new UIBreak() );
	container.add( overlayText, new UIText( 'overlays' ), new UIBreak() );
	container.add( snapText, new UIText( 'OSNAP' ), new UIBreak() );
	container.dom.title = 'CPU timings in milliseconds. Render time measures draw submission, not GPU execution. Overlays include selection and grip updates; OSNAP measures the latest pointer query.';

	signals.objectAdded.add( scheduleUpdate );
	signals.objectRemoved.add( scheduleUpdate );
	signals.geometryChanged.add( scheduleUpdate );
	signals.sceneGraphChanged.add( scheduleUpdate );
	signals.objectChanged.add( scheduleUpdate );
	signals.objectsChanged?.add( scheduleUpdate );
	signals.sceneRendered.add( updateFrametime );

	//
	let updateScheduled = false;
	function scheduleUpdate() {
		if ( updateScheduled ) return;
		updateScheduled = true;
		requestAnimationFrame( () => {
			updateScheduled = false;
			update();
		} );
	}

	function update() {

		const scene = editor.scene;

		let objects = 0, vertices = 0, triangles = 0;
		const savedEntities = new Set();

		function visit( object, scope ) {

			// Sources hidden by batching still represent visible drawing objects.
			// The synthetic render batch must not be counted a second time.
			if ( object.userData?.odaMergedRender ) return;
			if ( object.odaMergedRecord ? ! object.odaMergedRecord.visible : ! object.visible ) return;

			const savedKey = object.userData?.odaSavedEntityKey;
			const identity = savedKey ? `${ scope.uuid }:${ savedKey }` : null;
			if ( ! identity || ! savedEntities.has( identity ) ) objects ++;
			if ( identity ) savedEntities.add( identity );
			const geometry = object.geometry;
			const position = geometry?.attributes?.position;
			if ( position && ( object.isMesh || object.isPoints || object.isLine ) ) {

				vertices += position.count;
				if ( object.isMesh ) triangles += ( geometry.index?.count ?? position.count ) / 3;

			}

			for ( const child of object.children ) visit( child, scope );

		}

		for ( const child of scene.children ) visit( child, child );

		objectsText.setValue( objects.format() );
		verticesText.setValue( vertices.format() );
		trianglesText.setValue( triangles.format() );

	}

	function updateFrametime( frametime, timing = {} ) {

		frametimeText.setValue( Number( frametime ).toFixed( 2 ) + ' ms' );
		frameCpuText.setValue( Number( timing.frameMs || frametime ).toFixed( 2 ) + ' ms' );
		overlayText.setValue( Number( timing.overlayMs || 0 ).toFixed( 2 ) + ' ms' );
		snapText.setValue( Number( editor.lastSnapQueryMs || 0 ).toFixed( 2 ) + ' ms' );

	}

	return container;

}

export { ViewportInfo };
