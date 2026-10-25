import { UIPanel } from './libs/ui.js';

import { ViewHelper as ViewHelperBase } from '../examples/jsm/helpers/ViewHelper.js';

class ViewHelper extends ViewHelperBase {

	constructor( editorCamera, container ) {

		super( editorCamera, container.dom, { position: 'top-right', size: 144 } );

		const panel = new UIPanel();
		panel.setId( 'viewHelper' );
		panel.setPosition( 'absolute' );
		panel.setRight( '0px' );
		panel.setTop( '0px' );
		panel.setHeight( '144px' );
		panel.setWidth( '144px' );
		panel.dom.classList.add( 'oda-view-helper' );

		let press = null;
		panel.dom.addEventListener( 'pointerup', ( event ) => {
			const start = press; press = null;
			// A canvas drag may end over the helper, particularly on small
			// viewports. Only a click that started here can change the view.
			if ( ! start || start.id !== event.pointerId || Math.hypot( event.clientX - start.x, event.clientY - start.y ) > 4 ) return;
			event.stopPropagation();
			this.handleClick( event );
		} );
		panel.dom.addEventListener( 'pointerdown', ( event ) => {
			if ( event.button !== 0 ) return;
			press = { id: event.pointerId, x: event.clientX, y: event.clientY };
			event.stopPropagation();
		} );
		panel.dom.addEventListener( 'pointercancel', () => { press = null; } );

		container.add( panel );

	}

}

export { ViewHelper };
