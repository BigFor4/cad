// Pure 2D geometry for the CAD modify/inquiry commands (EXTEND, FILLET, CHAMFER,
// BREAK, JOIN, DIVIDE, LENGTHEN, ARRAYPOLAR, NGON, ANGLE, ID). Points are plain
// {x, z} objects on the drawing plane; the viewport converts to/from THREE and
// owns picking, undo and rendering. No CAD SDK or third-party geometry library.

const EPSILON = 1e-9;

const sub = ( a, b ) => ( { x: a.x - b.x, z: a.z - b.z } );
const add = ( a, b ) => ( { x: a.x + b.x, z: a.z + b.z } );
const scale = ( a, s ) => ( { x: a.x * s, z: a.z * s } );
const dot = ( a, b ) => a.x * b.x + a.z * b.z;
const cross = ( a, b ) => a.x * b.z - a.z * b.x;
const length = a => Math.hypot( a.x, a.z );
const distance = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );
const plain = point => ( { x: Number( point.x ), z: Number( point.z ) } );
const finite = point => Number.isFinite( point?.x ) && Number.isFinite( point?.z );
const normalize = a => {
	const size = length( a );
	return size > EPSILON ? { x: a.x / size, z: a.z / size } : null;
};

export function polylineLength( points ) {
	let total = 0;
	for ( let index = 1; index < points.length; index ++ ) total += distance( points[ index - 1 ], points[ index ] );
	return total;
}

// Remove consecutive duplicates so segment math never divides by zero.
export function cleanPolyline( points, tolerance = 1e-9 ) {
	const result = [];
	for ( const point of points || [] ) {
		if ( ! finite( point ) ) continue;
		if ( ! result.length || distance( result[ result.length - 1 ], point ) > tolerance ) result.push( plain( point ) );
	}
	return result;
}

export function isClosedPolyline( points, tolerance = 1e-7 ) {
	return points.length > 2 && distance( points[ 0 ], points[ points.length - 1 ] ) <= tolerance;
}

// Infinite-line intersection: a + u*t, b + v*s.
export function lineIntersection( a, u, b, v ) {
	const denominator = cross( u, v );
	if ( Math.abs( denominator ) < EPSILON * Math.max( 1, length( u ) * length( v ) ) ) return null;
	const t = cross( sub( b, a ), v ) / denominator;
	const s = cross( sub( b, a ), u ) / denominator;
	return { point: add( a, scale( u, t ) ), t, s };
}

export function nearestOnPolyline( points, point ) {
	let best = null;
	let travelled = 0;
	for ( let index = 0; index + 1 < points.length; index ++ ) {
		const start = points[ index ];
		const delta = sub( points[ index + 1 ], start );
		const size = length( delta );
		const ratio = size > EPSILON ? Math.max( 0, Math.min( 1, dot( sub( point, start ), delta ) / ( size * size ) ) ) : 0;
		const projected = add( start, scale( delta, ratio ) );
		const gap = distance( projected, point );
		if ( ! best || gap < best.distance - EPSILON ) best = { segment: index, ratio, point: projected, distance: gap, station: travelled + size * ratio };
		travelled += size;
	}
	return best;
}

export function pointAtStation( points, station ) {
	let travelled = 0;
	for ( let index = 0; index + 1 < points.length; index ++ ) {
		const size = distance( points[ index ], points[ index + 1 ] );
		if ( station <= travelled + size || index === points.length - 2 ) {
			const ratio = size > EPSILON ? Math.max( 0, Math.min( 1, ( station - travelled ) / size ) ) : 0;
			return { point: add( points[ index ], scale( sub( points[ index + 1 ], points[ index ] ), ratio ) ), segment: index };
		}
		travelled += size;
	}
	return points.length ? { point: plain( points[ points.length - 1 ] ), segment: Math.max( 0, points.length - 2 ) } : null;
}

// The polyline between two stations (station0 < station1), including interior vertices.
export function slicePolyline( points, station0, station1 ) {
	const total = polylineLength( points );
	const from = Math.max( 0, Math.min( total, station0 ) );
	const to = Math.max( 0, Math.min( total, station1 ) );
	if ( to - from <= EPSILON ) return [];
	const result = [ pointAtStation( points, from ).point ];
	let travelled = 0;
	for ( let index = 1; index < points.length; index ++ ) {
		travelled += distance( points[ index - 1 ], points[ index ] );
		if ( travelled > from + EPSILON && travelled < to - EPSILON ) result.push( plain( points[ index ] ) );
	}
	result.push( pointAtStation( points, to ).point );
	return cleanPolyline( result );
}

// EXTEND: lengthen the picked end of an open polyline along its end segment to
// the nearest boundary segment crossed beyond that end.
export function extendPolylineEnd( points, pick, boundaries ) {
	const path = cleanPolyline( points );
	if ( path.length < 2 || isClosedPolyline( path ) ) return { error: 'closed' };
	const atStart = distance( pick, path[ 0 ] ) < distance( pick, path[ path.length - 1 ] );
	const end = atStart ? path[ 0 ] : path[ path.length - 1 ];
	const inner = atStart ? path[ 1 ] : path[ path.length - 2 ];
	const direction = normalize( sub( end, inner ) );
	if ( ! direction ) return { error: 'degenerate' };
	let best = null;
	for ( const boundary of boundaries || [] ) {
		const [ start, finish ] = boundary;
		if ( ! finite( start ) || ! finite( finish ) ) continue;
		const span = sub( finish, start );
		const hit = lineIntersection( end, direction, start, span );
		if ( ! hit || hit.t <= 1e-7 || hit.s < - 1e-9 || hit.s > 1 + 1e-9 ) continue;
		if ( ! best || hit.t < best.t ) best = hit;
	}
	if ( ! best ) return { error: 'noBoundary' };
	const next = path.slice();
	next[ atStart ? 0 : next.length - 1 ] = best.point;
	return { points: next, end: atStart ? 'start' : 'end', distance: best.t, point: best.point };
}

// LENGTHEN by a signed delta at the picked end (negative shortens).
export function lengthenPolylineEnd( points, pick, delta ) {
	const path = cleanPolyline( points );
	if ( path.length < 2 || ! Number.isFinite( delta ) || delta === 0 ) return { error: 'invalid' };
	if ( isClosedPolyline( path ) ) return { error: 'closed' };
	const atStart = distance( pick, path[ 0 ] ) < distance( pick, path[ path.length - 1 ] );
	const ordered = atStart ? path.slice().reverse() : path.slice();
	const total = polylineLength( ordered );
	let next;
	if ( delta > 0 ) {
		const direction = normalize( sub( ordered[ ordered.length - 1 ], ordered[ ordered.length - 2 ] ) );
		if ( ! direction ) return { error: 'degenerate' };
		next = ordered.slice();
		next[ next.length - 1 ] = add( ordered[ ordered.length - 1 ], scale( direction, delta ) );
	} else {
		if ( total + delta <= 1e-7 ) return { error: 'tooShort' };
		next = slicePolyline( ordered, 0, total + delta );
	}
	return { points: atStart ? next.reverse() : next, length: total + delta };
}

// The two segment endpoints FILLET/CHAMFER keep and move: the polyline's free
// vertex on the picked end segment moves; the inner vertex stays fixed.
function filletLeg( points, pick, corner ) {
	const path = cleanPolyline( points );
	if ( path.length < 2 ) return { error: 'degenerate' };
	if ( isClosedPolyline( path ) ) return { error: 'closed' };
	const nearest = nearestOnPolyline( path, pick );
	const last = path.length - 2;
	let moveIndex;
	if ( path.length === 2 ) {
		const direction = sub( path[ 1 ], path[ 0 ] );
		const tPick = dot( sub( pick, path[ 0 ] ), direction );
		const tCorner = dot( sub( corner, path[ 0 ] ), direction );
		const side = Math.sign( tPick - tCorner ) || - 1;
		const t0 = - tCorner * side;
		const t1 = ( dot( direction, direction ) - tCorner ) * side;
		// Keep the endpoint farthest out on the picked side of the corner.
		moveIndex = t0 >= t1 ? 1 : 0;
	} else if ( nearest.segment === 0 && nearest.segment !== last ) moveIndex = 0;
	else if ( nearest.segment === last && nearest.segment !== 0 ) moveIndex = path.length - 1;
	else return { error: 'notEndSegment' };
	const fixedIndex = moveIndex === 0 ? 1 : path.length - 2;
	return { path, moveIndex, fixed: path[ fixedIndex ] };
}

function cornerSetup( first, firstPick, second, secondPick ) {
	const a = cleanPolyline( first );
	const b = cleanPolyline( second );
	if ( a.length < 2 || b.length < 2 ) return { error: 'degenerate' };
	const nearA = nearestOnPolyline( a, firstPick );
	const nearB = nearestOnPolyline( b, secondPick );
	const a0 = a[ nearA.segment ], a1 = a[ nearA.segment + 1 ];
	const b0 = b[ nearB.segment ], b1 = b[ nearB.segment + 1 ];
	const hit = lineIntersection( a0, sub( a1, a0 ), b0, sub( b1, b0 ) );
	if ( ! hit ) return { error: 'parallel' };
	const corner = hit.point;
	const legA = filletLeg( a, firstPick, corner );
	if ( legA.error ) return legA;
	const legB = filletLeg( b, secondPick, corner );
	if ( legB.error ) return legB;
	const toA = normalize( sub( legA.fixed, corner ) );
	const toB = normalize( sub( legB.fixed, corner ) );
	if ( ! toA || ! toB ) return { error: 'degenerate' };
	return { corner, legA, legB, toA, toB, reachA: distance( legA.fixed, corner ), reachB: distance( legB.fixed, corner ) };
}

function replaceEnd( leg, point ) {
	const next = leg.path.slice();
	next[ leg.moveIndex ] = plain( point );
	return cleanPolyline( next );
}

export function arcPoints( center, radius, startAngle, sweep, segments = 24 ) {
	const count = Math.max( 2, Math.ceil( Math.abs( sweep ) / ( Math.PI / 2 ) * segments / 4 ) * 4 );
	return Array.from( { length: count + 1 }, ( _, index ) => {
		const angle = startAngle + sweep * index / count;
		return { x: center.x + Math.cos( angle ) * radius, z: center.z + Math.sin( angle ) * radius };
	} );
}

// FILLET two open polylines at their picked end segments. Radius 0 joins the
// two ends at the corner (trim/extend), like the CAD convention.
export function filletPolylines( first, firstPick, second, secondPick, radius = 0 ) {
	if ( ! Number.isFinite( radius ) || radius < 0 ) return { error: 'invalid' };
	const setup = cornerSetup( first, firstPick, second, secondPick );
	if ( setup.error ) return setup;
	const { corner, legA, legB, toA, toB, reachA, reachB } = setup;
	if ( radius <= EPSILON ) return { first: replaceEnd( legA, corner ), second: replaceEnd( legB, corner ), arc: null, corner };
	const included = Math.acos( Math.max( - 1, Math.min( 1, dot( toA, toB ) ) ) );
	if ( included < 1e-6 || Math.PI - included < 1e-6 ) return { error: 'parallel' };
	const tangent = radius / Math.tan( included / 2 );
	if ( tangent > reachA + 1e-7 || tangent > reachB + 1e-7 ) return { error: 'radiusTooLarge' };
	const tangentA = add( corner, scale( toA, tangent ) );
	const tangentB = add( corner, scale( toB, tangent ) );
	const bisector = normalize( add( toA, toB ) );
	const center = add( corner, scale( bisector, radius / Math.sin( included / 2 ) ) );
	const startAngle = Math.atan2( tangentA.z - center.z, tangentA.x - center.x );
	let sweep = Math.atan2( tangentB.z - center.z, tangentB.x - center.x ) - startAngle;
	while ( sweep > Math.PI ) sweep -= Math.PI * 2;
	while ( sweep < - Math.PI ) sweep += Math.PI * 2;
	const arc = arcPoints( center, radius, startAngle, sweep );
	arc[ 0 ] = tangentA; arc[ arc.length - 1 ] = tangentB;
	return { first: replaceEnd( legA, tangentA ), second: replaceEnd( legB, tangentB ), arc, center, corner, radius };
}

// CHAMFER two open polylines: distance1 along the first, distance2 along the second.
export function chamferPolylines( first, firstPick, second, secondPick, distance1 = 0, distance2 = distance1 ) {
	if ( ! Number.isFinite( distance1 ) || ! Number.isFinite( distance2 ) || distance1 < 0 || distance2 < 0 ) return { error: 'invalid' };
	const setup = cornerSetup( first, firstPick, second, secondPick );
	if ( setup.error ) return setup;
	const { corner, legA, legB, toA, toB, reachA, reachB } = setup;
	if ( distance1 > reachA + 1e-7 || distance2 > reachB + 1e-7 ) return { error: 'distanceTooLarge' };
	const pointA = add( corner, scale( toA, distance1 ) );
	const pointB = add( corner, scale( toB, distance2 ) );
	const bevel = distance( pointA, pointB ) > 1e-9 ? [ pointA, pointB ] : null;
	return { first: replaceEnd( legA, pointA ), second: replaceEnd( legB, pointB ), bevel, corner };
}

// BREAK between two picked points. Open polylines keep the two outer pieces;
// closed ones keep the path from the second point back around to the first.
// With the same point twice the polyline is split there (BREAKATPOINT).
export function breakPolyline( points, firstPick, secondPick = firstPick, closed = false ) {
	let path = cleanPolyline( points );
	if ( path.length < 2 ) return { error: 'degenerate' };
	const isClosed = closed || isClosedPolyline( path );
	if ( isClosed && distance( path[ 0 ], path[ path.length - 1 ] ) > 1e-7 ) path = path.concat( [ path[ 0 ] ] );
	const total = polylineLength( path );
	const a = nearestOnPolyline( path, firstPick ).station;
	const b = nearestOnPolyline( path, secondPick ).station;
	const single = Math.abs( a - b ) <= 1e-7;
	if ( ! isClosed ) {
		const low = Math.min( a, b ), high = Math.max( a, b );
		if ( single && ( low <= 1e-7 || high >= total - 1e-7 ) ) return { error: 'atEnd' };
		const pieces = [ slicePolyline( path, 0, low ), slicePolyline( path, high, total ) ].filter( piece => piece.length >= 2 );
		return pieces.length ? { pieces } : { error: 'nothingLeft' };
	}
	if ( single ) {
		// A closed loop opened at one point becomes one open polyline.
		const piece = slicePolyline( path, a, total ).concat( slicePolyline( path, 0, a ).slice( 1 ) );
		return { pieces: [ cleanPolyline( piece ) ] };
	}
	const piece = b > a
		? slicePolyline( path, b, total ).concat( slicePolyline( path, 0, a ).slice( 1 ) )
		: slicePolyline( path, b, a );
	const cleaned = cleanPolyline( piece );
	return cleaned.length >= 2 ? { pieces: [ cleaned ] } : { error: 'nothingLeft' };
}

// JOIN open polylines whose endpoints coincide into as few chains as possible.
export function joinPolylines( paths, tolerance = 1e-6 ) {
	const pending = ( paths || [] ).map( ( path, source ) => ( { path: cleanPolyline( path ), source } ) ).filter( item => item.path.length >= 2 );
	const chains = [];
	while ( pending.length ) {
		const seed = pending.shift();
		let chain = seed.path;
		const members = [ seed.source ];
		let grown = true;
		while ( grown && ! isClosedPolyline( chain, tolerance ) ) {
			grown = false;
			for ( let index = 0; index < pending.length; index ++ ) {
				const candidate = pending[ index ].path;
				const head = chain[ 0 ], tail = chain[ chain.length - 1 ];
				const first = candidate[ 0 ], last = candidate[ candidate.length - 1 ];
				let next = null;
				if ( distance( tail, first ) <= tolerance ) next = chain.concat( candidate.slice( 1 ) );
				else if ( distance( tail, last ) <= tolerance ) next = chain.concat( candidate.slice().reverse().slice( 1 ) );
				else if ( distance( head, last ) <= tolerance ) next = candidate.concat( chain.slice( 1 ) );
				else if ( distance( head, first ) <= tolerance ) next = candidate.slice().reverse().concat( chain.slice( 1 ) );
				if ( next ) { chain = next; members.push( pending[ index ].source ); pending.splice( index, 1 ); grown = true; break; }
			}
		}
		const closed = isClosedPolyline( chain, tolerance );
		if ( closed ) chain[ chain.length - 1 ] = plain( chain[ 0 ] );
		chains.push( { points: chain, closed, members } );
	}
	return chains;
}

// DIVIDE: N-1 points for an open polyline, N points for a closed loop.
export function dividePolyline( points, count, closed = false ) {
	const path = cleanPolyline( points );
	const segments = Math.floor( count );
	if ( path.length < 2 || ! Number.isFinite( count ) || segments < 2 || segments > 32767 ) return { error: 'invalid' };
	const isClosed = closed || isClosedPolyline( path );
	const loop = isClosed && distance( path[ 0 ], path[ path.length - 1 ] ) > 1e-7 ? path.concat( [ path[ 0 ] ] ) : path;
	const total = polylineLength( loop );
	if ( total <= EPSILON ) return { error: 'degenerate' };
	const markers = [];
	for ( let index = isClosed ? 0 : 1; index < segments; index ++ ) markers.push( pointAtStation( loop, total * index / segments ).point );
	return { points: markers, length: total, step: total / segments };
}

// MEASURE-style placement every fixed distance from the start.
export function measurePolyline( points, step ) {
	const path = cleanPolyline( points );
	if ( path.length < 2 || ! Number.isFinite( step ) || step <= 0 ) return { error: 'invalid' };
	const total = polylineLength( path );
	if ( total / step > 32767 ) return { error: 'tooMany' };
	const markers = [];
	for ( let station = step; station < total - 1e-9; station += step ) markers.push( pointAtStation( path, station ).point );
	return { points: markers, length: total };
}

// Regular polygon. inscribed: the radius reaches a vertex (the clicked point);
// circumscribed: the radius reaches the midpoint of an edge.
export function regularPolygonPoints( center, radiusPoint, sides, inscribed = true ) {
	const count = Math.floor( sides );
	const radius = distance( center, radiusPoint );
	if ( ! Number.isFinite( sides ) || count < 3 || count > 1024 || radius <= EPSILON ) return null;
	const baseAngle = Math.atan2( radiusPoint.z - center.z, radiusPoint.x - center.x ) + ( inscribed ? 0 : Math.PI / count );
	const vertexRadius = inscribed ? radius : radius / Math.cos( Math.PI / count );
	return Array.from( { length: count }, ( _, index ) => {
		const angle = baseAngle + index * Math.PI * 2 / count;
		return { x: center.x + Math.cos( angle ) * vertexRadius, z: center.z + Math.sin( angle ) * vertexRadius };
	} );
}

// Rotation angles (radians, counter-clockwise in CAD) for ARRAYPOLAR. A full
// 360° fill spaces items evenly without duplicating the source position.
export function polarArrayAngles( count, fillAngleDegrees = 360 ) {
	const items = Math.floor( count );
	if ( ! Number.isFinite( count ) || items < 2 || items > 1000 || ! Number.isFinite( fillAngleDegrees ) || fillAngleDegrees === 0 || Math.abs( fillAngleDegrees ) > 360 ) return null;
	const full = Math.abs( Math.abs( fillAngleDegrees ) - 360 ) < 1e-9;
	const step = fillAngleDegrees / ( full ? items : items - 1 ) * Math.PI / 180;
	return Array.from( { length: items - 1 }, ( _, index ) => step * ( index + 1 ) );
}

// Offsets for ARRAYRECT, excluding the source cell (row 0, column 0).
export function rectangularArrayOffsets( rows, columns, rowSpacing, columnSpacing ) {
	const r = Math.floor( rows ), c = Math.floor( columns );
	if ( ! [ rows, columns, rowSpacing, columnSpacing ].every( Number.isFinite ) || r < 1 || c < 1 || r * c < 2 || r * c > 10000 ) return null;
	const offsets = [];
	for ( let row = 0; row < r; row ++ ) for ( let column = 0; column < c; column ++ ) {
		if ( row || column ) offsets.push( { x: column * columnSpacing, y: row * rowSpacing } );
	}
	return offsets;
}

// Angle inquiry: the smaller angle between two directions, in degrees.
export function angleBetween( firstStart, firstEnd, secondStart, secondEnd ) {
	const u = normalize( sub( firstEnd, firstStart ) );
	const v = normalize( sub( secondEnd, secondStart ) );
	if ( ! u || ! v ) return null;
	return Math.acos( Math.max( - 1, Math.min( 1, dot( u, v ) ) ) ) * 180 / Math.PI;
}

// Angle at a vertex between two picked points (0–180°).
export function vertexAngle( vertex, first, second ) {
	return angleBetween( vertex, first, vertex, second );
}

// For a picked segment pair, the angle of the two lines as drawn (0–180°).
export function segmentAngle( first, firstPick, second, secondPick ) {
	const a = cleanPolyline( first ), b = cleanPolyline( second );
	if ( a.length < 2 || b.length < 2 ) return null;
	const nearA = nearestOnPolyline( a, firstPick ), nearB = nearestOnPolyline( b, secondPick );
	const a0 = a[ nearA.segment ], a1 = a[ nearA.segment + 1 ], b0 = b[ nearB.segment ], b1 = b[ nearB.segment + 1 ];
	const hit = lineIntersection( a0, sub( a1, a0 ), b0, sub( b1, b0 ) );
	if ( ! hit ) return { degrees: 0, parallel: true };
	// Measure the opening that contains the two pick points, as CAD angle dimensions do.
	const toA = normalize( sub( nearA.point, hit.point ) ) || normalize( sub( a1, a0 ) );
	const toB = normalize( sub( nearB.point, hit.point ) ) || normalize( sub( b1, b0 ) );
	return { degrees: Math.acos( Math.max( - 1, Math.min( 1, dot( toA, toB ) ) ) ) * 180 / Math.PI, vertex: hit.point };
}

// Editor world (x, z) to CAD XY for display (DWG XY maps to Three -X, Z).
export function editorToCadXY( point ) {
	return { x: - point.x, y: point.z };
}
