export function hasTextBoxResized( initial, current, tolerance = 1 ) {
	return Math.abs( current.width - initial.width ) > tolerance ||
		Math.abs( current.height - initial.height ) > tolerance;
}

export function getTextBoxResizeEndpoint( bounds, startScreen, endScreen ) {
	return {
		x: endScreen.x < startScreen.x ? bounds.left : bounds.right,
		y: endScreen.y < startScreen.y ? bounds.top : bounds.bottom
	};
}

export function getTextBoxResizeEndpointIfResized( initial, current, bounds, startScreen, endScreen ) {
	if ( ! hasTextBoxResized( initial, current ) ) return null;
	return getTextBoxResizeEndpoint( bounds, startScreen, endScreen );
}
