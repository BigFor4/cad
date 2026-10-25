export function measurePolygonArea ( points ) {
	if ( ! Array.isArray( points ) || points.length < 3 ) return null
	let twiceArea = 0
	let perimeter = 0
	for ( let index = 0; index < points.length; index ++ ) {
		const current = points[ index ]
		const next = points[ ( index + 1 ) % points.length ]
		if ( ! Number.isFinite( current?.x ) || ! Number.isFinite( current?.z ) || ! Number.isFinite( next?.x ) || ! Number.isFinite( next?.z ) ) return null
		twiceArea += current.x * next.z - next.x * current.z
		perimeter += Math.hypot( next.x - current.x, next.z - current.z )
	}
	return { area: Math.abs( twiceArea ) / 2, perimeter }
}

export function getPolygonCentroid ( points ) {
	if ( ! Array.isArray( points ) || points.length < 3 ) return null
	let twiceArea = 0
	let x = 0
	let z = 0
	for ( let index = 0; index < points.length; index ++ ) {
		const current = points[ index ]
		const next = points[ ( index + 1 ) % points.length ]
		if ( ! Number.isFinite( current?.x ) || ! Number.isFinite( current?.z ) || ! Number.isFinite( next?.x ) || ! Number.isFinite( next?.z ) ) return null
		const cross = current.x * next.z - next.x * current.z
		twiceArea += cross
		x += ( current.x + next.x ) * cross
		z += ( current.z + next.z ) * cross
	}
	if ( Math.abs( twiceArea ) < 1e-9 ) {
		return {
			x: points.reduce( ( total, point ) => total + point.x, 0 ) / points.length,
			z: points.reduce( ( total, point ) => total + point.z, 0 ) / points.length
		}
	}
	return { x: x / ( 3 * twiceArea ), z: z / ( 3 * twiceArea ) }
}
