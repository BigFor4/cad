export function getZoomAdjustedWorldUnitsPerPixel ( camera, viewportHeight, depth = 1 ) {
	const height = Math.max( viewportHeight, 1 )
	const zoom = Math.max( Math.abs( camera.zoom || 1 ), 0.000001 )
	if ( camera.isOrthographicCamera ) return Math.abs( camera.top - camera.bottom ) / ( height * zoom )
	const fovRadians = camera.fov * Math.PI / 180
	return ( 2 * Math.max( Math.abs( depth ), 0.001 ) * Math.tan( fovRadians / 2 ) ) / ( height * zoom )
}
