function cross ( a, b ) {
	return a.x * b.z - a.z * b.x
}

function subtract ( a, b ) {
	return { x: a.x - b.x, z: a.z - b.z }
}

function normalizedNormal ( start, end, distance ) {
	const dx = end.x - start.x
	const dz = end.z - start.z
	const length = Math.hypot( dx, dz )
	if ( length < 1e-9 ) return null
	return { x: - dz / length * distance, z: dx / length * distance }
}

function lineIntersection ( a, directionA, b, directionB ) {
	const denominator = cross( directionA, directionB )
	if ( Math.abs( denominator ) < 1e-9 ) return null
	const t = cross( subtract( b, a ), directionB ) / denominator
	return { x: a.x + directionA.x * t, z: a.z + directionA.z * t }
}

export function getNearestSegmentSide ( points, point, closed = false ) {
	if ( ! Array.isArray( points ) || points.length < 2 || ! point ) return 1
	const segmentCount = closed ? points.length : points.length - 1
	let best = null
	for ( let index = 0; index < segmentCount; index ++ ) {
		const start = points[ index ]
		const end = points[ ( index + 1 ) % points.length ]
		const delta = subtract( end, start )
		const lengthSquared = delta.x * delta.x + delta.z * delta.z
		if ( lengthSquared < 1e-12 ) continue
		const ratio = Math.max( 0, Math.min( 1, ( ( point.x - start.x ) * delta.x + ( point.z - start.z ) * delta.z ) / lengthSquared ) )
		const projection = { x: start.x + delta.x * ratio, z: start.z + delta.z * ratio }
		const distance = ( point.x - projection.x ) ** 2 + ( point.z - projection.z ) ** 2
		if ( ! best || distance < best.distance ) best = { start, end, distance }
	}
	if ( ! best ) return 1
	return cross( subtract( best.end, best.start ), subtract( point, best.start ) ) >= 0 ? 1 : -1
}

export function offsetPolyline ( points, distance, side = 1, closed = false ) {
	if ( ! Array.isArray( points ) || points.length < ( closed ? 3 : 2 ) || ! Number.isFinite( distance ) || distance <= 0 ) return null
	const count = points.length
	const normals = []
	const segmentCount = closed ? count : count - 1
	for ( let index = 0; index < segmentCount; index ++ ) {
		const normal = normalizedNormal( points[ index ], points[ ( index + 1 ) % count ], distance * Math.sign( side || 1 ) )
		if ( ! normal ) return null
		normals.push( normal )
	}
	const result = []
	for ( let index = 0; index < count; index ++ ) {
		if ( ! closed && index === 0 ) {
			result.push( { x: points[ index ].x + normals[ 0 ].x, z: points[ index ].z + normals[ 0 ].z } )
			continue
		}
		if ( ! closed && index === count - 1 ) {
			const normal = normals[ normals.length - 1 ]
			result.push( { x: points[ index ].x + normal.x, z: points[ index ].z + normal.z } )
			continue
		}
		const previous = normals[ ( index - 1 + normals.length ) % normals.length ]
		const next = normals[ index % normals.length ]
		const previousStart = { x: points[ index ].x + previous.x, z: points[ index ].z + previous.z }
		const nextStart = { x: points[ index ].x + next.x, z: points[ index ].z + next.z }
		const previousDirection = subtract( points[ index ], points[ ( index - 1 + count ) % count ] )
		const nextDirection = subtract( points[ ( index + 1 ) % count ], points[ index ] )
		const intersection = lineIntersection( previousStart, previousDirection, nextStart, nextDirection )
		if ( intersection && Math.hypot( intersection.x - points[ index ].x, intersection.z - points[ index ].z ) <= distance * 20 ) result.push( intersection )
		else {
			result.push( previousStart, nextStart )
		}
	}
	return result.every( point => Number.isFinite( point.x ) && Number.isFinite( point.z ) ) ? result : null
}

export function offsetCircleRadius ( radius, distance, side = 1 ) {
	if ( ! Number.isFinite( radius ) || ! Number.isFinite( distance ) || radius <= 0 || distance <= 0 ) return null
	const nextRadius = radius + distance * Math.sign( side || 1 )
	return nextRadius > 1e-9 ? nextRadius : null
}
