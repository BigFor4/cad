import { tr } from './DrawingI18n.mjs';
// Only the pending endpoint changes. No scene entity exists until confirmation.
export function getDimensionEndpoint( anchor, length, angle ) {
	if ( ! Number.isFinite( length ) || length <= 0 || ! Number.isFinite( angle ) ) return null;
	const radians = angle * Math.PI / 180;
	return { x: anchor.x - length * Math.cos( radians ), y: anchor.y || 0, z: anchor.z + length * Math.sin( radians ) };
}

export function createDrawingDimensionInput( container, { onChange, onConfirm, onCancel } ) {
	const panel = document.createElement( 'div' );
	panel.className = 'oda-dimension-input';
	panel.setAttribute( 'role', 'group' );
	panel.setAttribute( 'aria-label', 'Pending segment dimensions' );
	panel.style.cssText = 'position:absolute;display:none;z-index:1006;padding:6px;border:1px solid #ed9a50;border-radius:4px;background:#202830;color:#fff;font:12px Arial;box-shadow:0 2px 8px #0006;max-width:calc(100% - 12px);box-sizing:border-box;';
	const fields = [ 'Length', 'Angle' ].map( name => {
		const label = document.createElement( 'label' );
		label.textContent = name === 'Angle' ? ' ∠ ' : 'Length ';
		const input = document.createElement( 'input' );
		input.type = 'number'; input.step = 'any'; input.required = true;
		if ( name === 'Length' ) input.min = '0.000001';
		input.setAttribute( 'aria-label', `Segment ${ name.toLowerCase() }` );
		input.style.cssText = 'width:82px;max-width:25vw;background:#10171e;color:white;border:1px solid #8092a3;padding:3px;font:12px Arial;';
		label.appendChild( input ); panel.appendChild( label );
		return input;
	} );
	const hint = document.createElement( 'small' );
	hint.textContent = tr( 'runtime.dimensionHint', 'Enter / next point: accept · Esc: cancel' );
	hint.style.cssText = 'display:block;padding-top:4px;color:#bdc9d4;font-size:10px;';
	panel.appendChild( hint ); container.appendChild( panel );
	const [ length, angle ] = fields;
	const values = () => fields.every( field => field.value.trim() && field.checkValidity() ) ? [ Number( length.value ), Number( angle.value ) ] : null;
	for ( const name of [ 'pointerdown', 'mousedown', 'click', 'dblclick' ] ) panel.addEventListener( name, event => event.stopPropagation() );
	panel.addEventListener( 'input', () => { const v = values(); if ( v ) onChange( ...v ); } );
	panel.addEventListener( 'keydown', event => {
		event.stopPropagation();
		if ( event.key === 'Enter' ) { event.preventDefault(); if ( values() ) onConfirm(); else fields.find( field => ! field.checkValidity() )?.reportValidity(); }
		if ( event.key === 'Escape' ) { event.preventDefault(); onCancel(); }
	} );
	return {
		show( point, distance, degrees, radius = false ) {
			length.parentNode.firstChild.textContent = radius ? 'Radius ' : 'Length ';
			length.value = Number( distance.toFixed( 6 ) ); angle.value = Number( degrees.toFixed( 6 ) );
			panel.style.display = 'block';
			panel.style.left = `${ Math.max( 6, Math.min( point.x + 14, container.clientWidth - panel.offsetWidth - 6 ) ) }px`;
			panel.style.top = `${ Math.max( 6, Math.min( point.y + 14, container.clientHeight - panel.offsetHeight - 6 ) ) }px`;
			length.focus( { preventScroll: true } ); length.select();
		},
		validate() { const v = values(); if ( ! v ) { fields.find( f => ! f.checkValidity() )?.reportValidity(); return false; } onChange( ...v ); return true; },
		hide() { if ( panel.contains( document.activeElement ) ) document.activeElement.blur(); panel.style.display = 'none'; }
	};
}
