import * as THREE from '../build/three.module.js'
import { DRAWING_TOOL_ICON_PATHS } from './DrawingToolIconPaths.mjs'

export function getEditedGeometryPoints ( type, points, closed = false ) {
	if ( !points?.length ) return []
	if ( type === 'points' || type === 'pencil' ) return closed ? points.concat( [ points[ 0 ] ] ) : points
	if ( type === 'box' || type === 'textBox' ) {
		const [ start, end ] = points
		return [
			new THREE.Vector3( start.x, 0, start.z ), new THREE.Vector3( end.x, 0, start.z ),
			new THREE.Vector3( end.x, 0, start.z ), new THREE.Vector3( end.x, 0, end.z ),
			new THREE.Vector3( end.x, 0, end.z ), new THREE.Vector3( start.x, 0, end.z ),
			new THREE.Vector3( start.x, 0, end.z ), new THREE.Vector3( start.x, 0, start.z )
		]
	}
	if ( type === 'circle' ) {
		const [ center, edge ] = points
		const radius = Math.hypot( edge.x - center.x, edge.z - center.z )
		return Array.from( { length: 65 }, ( _, index ) => {
			const angle = index / 64 * Math.PI * 2
			return new THREE.Vector3( center.x + Math.cos( angle ) * radius, 0, center.z + Math.sin( angle ) * radius )
		} )
	}
	if ( type === 'ellipse' ) {
		const [ start, end ] = points
		const radiusX = Math.abs( end.x - start.x )
		const radiusZ = Math.abs( end.z - start.z )
		return Array.from( { length: 65 }, ( _, index ) => {
			const angle = index / 64 * Math.PI * 2
			return new THREE.Vector3( start.x + Math.cos( angle ) * radiusX, 0, start.z + Math.sin( angle ) * radiusZ )
		} )
	}
	if ( type === 'spline' ) {
		return points.length > 2
			? new THREE.CatmullRomCurve3( points, false, 'centripetal', 0.5 ).getPoints( Math.max( 24, points.length * 12 ) )
			: points
	}
	if ( type === 'arc' && points.length >= 3 ) return getArcPoints( points )
	return points
}

export function getMeasureSegmentLengths ( points ) {
	return points.slice( 1 ).map( ( point, index ) => point.distanceTo( points[ index ] ) )
}

export function getPointMarkerPoints ( point ) {
	return [ new THREE.Vector3( point.x, 0, point.z ) ]
}

export function getDimensionOffset ( start, end, placement = null ) {
	const dx = end.x - start.x
	const dz = end.z - start.z
	const length = Math.hypot( dx, dz )
	if ( length < 0.03 ) return 0
	const nx = -dz / length
	const nz = dx / length
	const minimum = Math.max( 0.18, length * 0.035 )
	if ( ! placement ) return minimum
	const projected = ( placement.x - start.x ) * nx + ( placement.z - start.z ) * nz
	return Math.abs( projected ) < minimum ? ( projected < 0 ? -minimum : minimum ) : projected
}

export function getApartmentSymbolSegments ( type, start, end, placement = null ) {
	let minX = Math.min( start.x, end.x )
	let maxX = Math.max( start.x, end.x )
	let minZ = Math.min( start.z, end.z )
	let maxZ = Math.max( start.z, end.z )
	let width = maxX - minX
	let depth = maxZ - minZ
	const point = ( x, z ) => new THREE.Vector3( x, 0, z )
	const line = ( ...coords ) => coords.map( ([ x, z ]) => point( x, z ) )
	const makeContour = coords => {
		const points = []
		for ( const [ x, z ] of coords ) {
			const next = point( x, z )
			if ( !points.length || points[ points.length - 1 ].distanceTo( next ) > 1e-9 ) points.push( next )
		}
		if ( points.length > 2 && points[ 0 ].distanceTo( points[ points.length - 1 ] ) > 1e-9 ) points.push( points[ 0 ].clone() )
		return points
	}
	// Polar 90° constrains a drag to one axis. Give symbols a square footprint in
	// the missing axis so cardinal placement still works; otherwise use the drag box.
	if ( width < 0.03 && depth < 0.03 ) return []
	if ( width < 0.03 ) {
		width = depth
		minX = ( start.x + end.x ) / 2 - width / 2
		maxX = minX + width
	}
	if ( depth < 0.03 ) {
		depth = width
		minZ = ( start.z + end.z ) / 2 - depth / 2
		maxZ = minZ + depth
	}
	// The plan camera has its screen Y axis opposite to SVG's downward Y axis.
	const vectorPaths = paths => {
		const sourcePoints = paths.flat()
		const sourceMinX = Math.min( ...sourcePoints.map(([ x ]) => x ) )
		const sourceMaxX = Math.max( ...sourcePoints.map(([ x ]) => x ) )
		const sourceMinY = Math.min( ...sourcePoints.map(([, y ]) => y ) )
		const sourceMaxY = Math.max( ...sourcePoints.map(([, y ]) => y ) )
		const sourceWidth = Math.max( 1e-9, sourceMaxX - sourceMinX )
		const sourceHeight = Math.max( 1e-9, sourceMaxY - sourceMinY )
		return paths.map( path => makeContour( path.map(([ x, y ]) => [
			minX + ( x - sourceMinX ) / sourceWidth * width,
			maxZ - ( y - sourceMinY ) / sourceHeight * depth
		]) ) )
	}
	if ( type === 'wall' ) {
		const dx = end.x - start.x
		const dz = end.z - start.z
		const length = Math.hypot( dx, dz )
		if ( length < 0.03 ) return []
		const ux = dx / length
		const uz = dz / length
		const nx = -uz
		const nz = ux
		const half = Math.max( 0.08, Math.min( 0.3, length * 0.035 ) )
		return DRAWING_TOOL_ICON_PATHS.wall.map( path => makeContour( path.map(([ x, y ]) => {
			const along = x / 256 * length
			const across = ( 0.5 - y / 256 ) * half * 2
			return [ start.x + ux * along + nx * across, start.z + uz * along + nz * across ]
		}) ) )
	}
	if ( type === 'dimension' ) {
		const dx = end.x - start.x
		const dz = end.z - start.z
		const length = Math.hypot( dx, dz )
		if ( length < 0.03 ) return []
		const nx = -dz / length
		const nz = dx / length
		const offset = getDimensionOffset( start, end, placement )
		const tick = Math.max( 0.12, Math.min( 0.32, length * 0.025 ) )
		const a = [ start.x + nx * offset, start.z + nz * offset ]
		const b = [ end.x + nx * offset, end.z + nz * offset ]
		return [
			line( [ start.x, start.z ], a ), line( [ end.x, end.z ], b ), line( a, b ),
			line( [ a[ 0 ] - ( dx / length + nx ) * tick, a[ 1 ] - ( dz / length + nz ) * tick ], [ a[ 0 ] + ( dx / length + nx ) * tick, a[ 1 ] + ( dz / length + nz ) * tick ] ),
			line( [ b[ 0 ] - ( dx / length + nx ) * tick, b[ 1 ] - ( dz / length + nz ) * tick ], [ b[ 0 ] + ( dx / length + nx ) * tick, b[ 1 ] + ( dz / length + nz ) * tick ] )
		]
	}
	if ( !DRAWING_TOOL_ICON_PATHS[ type ]) return []
	return vectorPaths( DRAWING_TOOL_ICON_PATHS[ type ] )
}

export function getArrowPoints ( start, end ) {
	const dx = end.x - start.x
	const dz = end.z - start.z
	const length = Math.hypot( dx, dz )
	if ( length < 0.001 ) return [ start.clone(), end.clone() ]
	const headLength = Math.min( length * 0.22, 0.8 )
	const halfWidth = headLength * 0.48
	const baseX = end.x - dx / length * headLength
	const baseZ = end.z - dz / length * headLength
	const normalX = -dz / length * halfWidth
	const normalZ = dx / length * halfWidth
	const left = new THREE.Vector3( baseX + normalX, 0, baseZ + normalZ )
	const right = new THREE.Vector3( baseX - normalX, 0, baseZ - normalZ )
	return [ start.clone(), end.clone(), left, end.clone(), right ]
}

export function getLeaderPoints ( points ) {
	if ( points.length < 2 ) return points
	const [ start, next ] = points
	const dx = next.x - start.x
	const dz = next.z - start.z
	const length = Math.hypot( dx, dz )
	if ( length < 0.001 ) return points
	const headLength = Math.min( length * 0.22, 0.8 )
	const halfWidth = headLength * 0.48
	const baseX = start.x + dx / length * headLength
	const baseZ = start.z + dz / length * headLength
	const normalX = -dz / length * halfWidth
	const normalZ = dx / length * halfWidth
	return [
		new THREE.Vector3( baseX + normalX, 0, baseZ + normalZ ), start.clone(),
		new THREE.Vector3( baseX - normalX, 0, baseZ - normalZ ), start.clone(),
		...points.slice( 1 ).map( point => point.clone() )
	]
}

export function getRevisionCloudPoints ( start, end, scallopsPerEdge = 6 ) {
	const minX = Math.min( start.x, end.x )
	const maxX = Math.max( start.x, end.x )
	const minZ = Math.min( start.z, end.z )
	const maxZ = Math.max( start.z, end.z )
	const width = maxX - minX
	const depth = maxZ - minZ
	if ( width < 0.001 || depth < 0.001 ) return []
	const edges = [
		[ new THREE.Vector3( minX, 0, minZ ), new THREE.Vector3( maxX, 0, minZ ), new THREE.Vector3( 0, 0, -1 ) ],
		[ new THREE.Vector3( maxX, 0, minZ ), new THREE.Vector3( maxX, 0, maxZ ), new THREE.Vector3( 1, 0, 0 ) ],
		[ new THREE.Vector3( maxX, 0, maxZ ), new THREE.Vector3( minX, 0, maxZ ), new THREE.Vector3( 0, 0, 1 ) ],
		[ new THREE.Vector3( minX, 0, maxZ ), new THREE.Vector3( minX, 0, minZ ), new THREE.Vector3( -1, 0, 0 ) ]
	]
	const result = []
	for ( const [ first, last, normal ] of edges ) {
		const dx = last.x - first.x
		const dz = last.z - first.z
		const edgeLength = Math.hypot( dx, dz )
		const count = Math.max( 2, Math.ceil( scallopsPerEdge * edgeLength / Math.max( width, depth ) ) )
		const radius = edgeLength / ( count * 2 )
		for ( let scallop = 0; scallop < count; scallop ++ ) {
			const centerX = first.x + dx * ( scallop + 0.5 ) / count
			const centerZ = first.z + dz * ( scallop + 0.5 ) / count
			for ( let sample = 0; sample < 8; sample ++ ) {
				const angle = Math.PI * sample / 7
				const along = -Math.cos( angle ) * radius
				const outward = Math.sin( angle ) * radius * 0.72
				result.push( new THREE.Vector3(
					centerX + dx / edgeLength * along + normal.x * outward,
					0,
					centerZ + dz / edgeLength * along + normal.z * outward
				) )
			}
		}
	}
	if ( result.length > 1 && result[ 0 ].distanceTo( result[ result.length - 1 ] ) < 0.001 ) result.pop()
	return result
}

function getArcPoints ( points ) {
	const [ first, middle, last ] = points
	const determinant = 2 * ( first.x * ( middle.z - last.z ) + middle.x * ( last.z - first.z ) + last.x * ( first.z - middle.z ) )
	if ( Math.abs( determinant ) < 0.001 ) return [ first, middle, last ]
	const firstSquared = first.x * first.x + first.z * first.z
	const middleSquared = middle.x * middle.x + middle.z * middle.z
	const lastSquared = last.x * last.x + last.z * last.z
	const center = new THREE.Vector3(
		( firstSquared * ( middle.z - last.z ) + middleSquared * ( last.z - first.z ) + lastSquared * ( first.z - middle.z ) ) / determinant,
		0,
		( firstSquared * ( last.x - middle.x ) + middleSquared * ( first.x - last.x ) + lastSquared * ( middle.x - first.x ) ) / determinant
	)
	const radius = center.distanceTo( new THREE.Vector3( first.x, 0, first.z ) )
	const startAngle = Math.atan2( first.z - center.z, first.x - center.x )
	const middleAngle = Math.atan2( middle.z - center.z, middle.x - center.x )
	const endAngle = Math.atan2( last.z - center.z, last.x - center.x )
	const normalize = angle => ( angle + Math.PI * 2 ) % ( Math.PI * 2 )
	const counterClockwiseSweep = normalize( endAngle - startAngle )
	const middleSweep = normalize( middleAngle - startAngle )
	const sweep = middleSweep <= counterClockwiseSweep ? counterClockwiseSweep : counterClockwiseSweep - Math.PI * 2
	return Array.from( { length: 49 }, ( _, index ) => {
		const angle = startAngle + sweep * index / 48
		return new THREE.Vector3( center.x + Math.cos( angle ) * radius, 0, center.z + Math.sin( angle ) * radius )
	} )
}
