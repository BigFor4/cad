function projectPoint ( point, start, end ) {
	const dx = end.x - start.x
	const dz = end.z - start.z
	const lengthSquared = dx * dx + dz * dz
	const t = lengthSquared === 0 ? 0 : Math.max( 0, Math.min( 1, ( ( point.x - start.x ) * dx + ( point.z - start.z ) * dz ) / lengthSquared ) )
	return { t, x: start.x + dx * t, z: start.z + dz * t, distanceSquared: ( point.x - ( start.x + dx * t ) ) ** 2 + ( point.z - ( start.z + dz * t ) ) ** 2 }
}

function segmentIntersection ( a, b, c, d ) {
	const rx = b.x - a.x
	const rz = b.z - a.z
	const sx = d.x - c.x
	const sz = d.z - c.z
	const denominator = rx * sz - rz * sx
	if ( Math.abs( denominator ) < 1e-9 ) return null
	const qx = c.x - a.x
	const qz = c.z - a.z
	const t = ( qx * sz - qz * sx ) / denominator
	const u = ( qx * rz - qz * rx ) / denominator
	// A cutter may cross exactly at a vertex shared by two target segments.
	// Excluding target endpoints here makes the result depend on how the same
	// visible line was split into geometry segments (or which side is first).
	if ( t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6 ) return null
	const clampedT = Math.max( 0, Math.min( 1, t ) )
	return { t: clampedT, x: a.x + rx * clampedT, z: a.z + rz * clampedT }
}

export function trimPolylineAtPoint ( points, cutterSegments, clickPoint ) {
	if ( ! Array.isArray( points ) || points.length < 2 || ! clickPoint ) return null
	let target = null
	for ( let index = 0; index < points.length - 1; index ++ ) {
		const projection = projectPoint( clickPoint, points[ index ], points[ index + 1 ] )
		if ( ! target || projection.distanceSquared < target.projection.distanceSquared ) target = { index, projection }
	}
	if ( ! target ) return null

	let intersection = null
	let bestDistance = Infinity
	for ( const cutter of cutterSegments || [] ) {
		const candidate = segmentIntersection( points[ target.index ], points[ target.index + 1 ], cutter[ 0 ], cutter[ 1 ] )
		if ( ! candidate ) continue
		const distance = Math.abs( candidate.t - target.projection.t )
		if ( distance < bestDistance ) {
			intersection = candidate
			bestDistance = distance
		}
	}
	if ( ! intersection ) return null

	const before = points.slice( 0, target.index + 1 )
	const after = points.slice( target.index + 1 )
	const trimPoint = { x: intersection.x, z: intersection.z }
	let pieces
	if ( target.projection.t < intersection.t ) {
		pieces = [ before, [ trimPoint, ...after ] ]
	} else {
		pieces = [ [ ...before, trimPoint ], after ]
	}
	return pieces.map( piece => piece.filter( ( point, index ) => index === 0 || Math.hypot( point.x - piece[ index - 1 ].x, point.z - piece[ index - 1 ].z ) > 1e-9 ) )
		.filter( piece => piece.length >= 2 && piece.some( ( point, index ) => index > 0 && Math.hypot( point.x - piece[ index - 1 ].x, point.z - piece[ index - 1 ].z ) > 1e-9 ) )
}

function intersectionParameters ( a, b, c, d ) {
	const rx = b.x - a.x
	const rz = b.z - a.z
	const sx = d.x - c.x
	const sz = d.z - c.z
	const denominator = rx * sz - rz * sx
	if ( Math.abs( denominator ) < 1e-9 ) return null
	const qx = c.x - a.x
	const qz = c.z - a.z
	const t = ( qx * sz - qz * sx ) / denominator
	const u = ( qx * rz - qz * rx ) / denominator
	if ( t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6 ) return null
	return { t: Math.max( 0, Math.min( 1, t ) ), u: Math.max( 0, Math.min( 1, u ) ) }
}

export function trimLineIntersectsStroke ( points, start, end ) {
	if ( ! Array.isArray( points ) || points.length < 2 ) return false
	for ( let index = 0; index + 1 < points.length; index ++ ) {
		if ( intersectionParameters( points[ index ], points[ index + 1 ], start, end ) ) return true
	}
	return false
}

export function getTrimLineStrokePreviewFromSegments ( points, cutterSegments, strokeSegments ) {
	if ( ! Array.isArray( points ) || points.length < 2 || !Array.isArray( strokeSegments ) || !strokeSegments.length ) return null
	const lengths = [ 0 ]
	for ( let index = 0; index + 1 < points.length; index ++ ) lengths.push( lengths[ index ] + Math.hypot( points[ index + 1 ].x - points[ index ].x, points[ index + 1 ].z - points[ index ].z ) )
	const total = lengths.at( -1 )
	if ( total <= 1e-9 ) return null
	const closed = Math.hypot( points[ 0 ].x - points.at( -1 ).x, points[ 0 ].z - points.at( -1 ).z ) <= 1e-6
	const along = ( segments ) => {
		const result = []
		for ( let index = 0; index + 1 < points.length; index ++ ) {
			for ( const segment of segments || [] ) {
				const hit = intersectionParameters( points[ index ], points[ index + 1 ], segment[ 0 ], segment[ 1 ] )
				if ( hit ) result.push( lengths[ index ] + ( lengths[ index + 1 ] - lengths[ index ] ) * hit.t )
			}
		}
		return result.sort( ( a, b ) => a - b )
	}
	const hits = along( strokeSegments )
	if ( ! hits.length ) return null
	const boundaries = along( cutterSegments ).filter( ( value, index, values ) => index === 0 || value - values[ index - 1 ] > 1e-6 )
	const intervals = []
	for ( const hit of hits ) {
		if ( closed && boundaries.length ) {
			const before = boundaries.filter( value => value < hit - 1e-6 ).at( -1 ) ?? boundaries.at( -1 ) - total
			const after = boundaries.find( value => value > hit + 1e-6 ) ?? boundaries[ 0 ] + total
			if ( before < 0 ) intervals.push( [ 0, after ], [ total + before, total ] )
			else if ( after > total ) intervals.push( [ 0, after - total ], [ before, total ] )
			else intervals.push( [ before, after ] )
		} else if ( closed ) intervals.push( [ 0, total ] )
		else intervals.push( [ boundaries.filter( value => value < hit - 1e-6 ).at( -1 ) ?? 0, boundaries.find( value => value > hit + 1e-6 ) ?? total ] )
	}
	intervals.sort( ( a, b ) => a[ 0 ] - b[ 0 ] )
	const merged = []
	for ( const interval of intervals ) {
		const previous = merged.at( -1 )
		if ( previous && interval[ 0 ] <= previous[ 1 ] + 1e-6 ) previous[ 1 ] = Math.max( previous[ 1 ], interval[ 1 ] )
		else merged.push( interval.slice() )
	}
	const pointAt = distance => {
		let index = 0
		while ( index + 1 < lengths.length && lengths[ index + 1 ] < distance ) index ++
		const span = lengths[ index + 1 ] - lengths[ index ]
		const t = span <= 1e-9 ? 0 : Math.max( 0, Math.min( 1, ( distance - lengths[ index ] ) / span ) )
		return { x: points[ index ].x + ( points[ index + 1 ].x - points[ index ].x ) * t, z: points[ index ].z + ( points[ index + 1 ].z - points[ index ].z ) * t }
	}
	const slice = ( from, to ) => {
		const result = [ pointAt( from ) ]
		for ( let index = 1; index + 1 < points.length; index ++ ) if ( lengths[ index ] > from + 1e-6 && lengths[ index ] < to - 1e-6 ) result.push( points[ index ] )
		result.push( pointAt( to ) )
		return result
	}
	const pieces = [], removedPieces = []
	let cursor = 0
	for ( const [ from, to ] of merged ) {
		if ( from - cursor > 1e-6 ) pieces.push( slice( cursor, from ) )
		if ( to - from > 1e-6 ) removedPieces.push( slice( from, to ) )
		cursor = Math.max( cursor, to )
	}
	if ( total - cursor > 1e-6 ) pieces.push( slice( cursor, total ) )
	if ( closed && pieces.length > 1 && Math.hypot( pieces[ 0 ][ 0 ].x - points[ 0 ].x, pieces[ 0 ][ 0 ].z - points[ 0 ].z ) < 1e-6 && Math.hypot( pieces.at( -1 ).at( -1 ).x - points.at( -1 ).x, pieces.at( -1 ).at( -1 ).z - points.at( -1 ).z ) < 1e-6 ) {
		const joined = [ ...pieces.at( -1 ), ...pieces[ 0 ].slice( 1 ) ]
		pieces.splice( pieces.length - 1, 1 )
		pieces.splice( 0, 1, joined )
	}
	return { pieces, removedPieces }
}

// A brush stroke removes the crossed part of each straight target segment.
// Existing linework intersections bound the erase interval on both sides.
export function getTrimLineStrokePreview ( points, cutterSegments, strokePoints ) {
	if ( ! Array.isArray( points ) || points.length < 2 || !Array.isArray( strokePoints ) || strokePoints.length < 2 ) return null
	const strokeSegments = []
	for ( let index = 0; index + 1 < strokePoints.length; index ++ ) strokeSegments.push( [ strokePoints[ index ], strokePoints[ index + 1 ] ] )
	return getTrimLineStrokePreviewFromSegments( points, cutterSegments, strokeSegments )
}

export function trimLineAtStroke ( points, cutterSegments, strokePoints ) {
	return getTrimLineStrokePreview( points, cutterSegments, strokePoints )?.pieces ?? null
}
