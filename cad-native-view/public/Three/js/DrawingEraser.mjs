// Build once per stroke; geometry queries only visit nearby brush samples.
export function createBrushIndex (brushes) {
 const size = brushes.reduce((max,p)=>Math.max(max,p.radius),0.001) * 2
 const cells = new Map()
 for (const brush of brushes) {
  const minX=Math.floor((brush.x-brush.radius)/size), maxX=Math.floor((brush.x+brush.radius)/size)
  const minZ=Math.floor((brush.z-brush.radius)/size), maxZ=Math.floor((brush.z+brush.radius)/size)
  for(let x=minX;x<=maxX;x++) for(let z=minZ;z<=maxZ;z++) {
   const key=`${x},${z}`
   if(!cells.has(key)) cells.set(key,[])
   cells.get(key).push(brush)
  }
 }
 return { query(bounds) {
  const minX=Math.floor(bounds.minX/size),maxX=Math.floor(bounds.maxX/size),minZ=Math.floor(bounds.minZ/size),maxZ=Math.floor(bounds.maxZ/size)
  const candidates=(maxX-minX+1)*(maxZ-minZ+1)>Math.max(128,cells.size*2) ? brushes : new Set()
  if(candidates!==brushes) for(let x=minX;x<=maxX;x++) for(let z=minZ;z<=maxZ;z++) for(const brush of cells.get(`${x},${z}`)||[]) candidates.add(brush)
  return Array.from(candidates).filter(p=>p.x+p.radius>=bounds.minX&&p.x-p.radius<=bounds.maxX&&p.z+p.radius>=bounds.minZ&&p.z-p.radius<=bounds.maxZ)
 } }
}

export function yieldDrawingWork () {
 return globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise(resolve => setTimeout(resolve,0))
}

function distanceSquared ( first, second ) {
	const dx = first.x - second.x
	const dz = first.z - second.z
	return dx * dx + dz * dz
}

function intervalInsideCircle ( start, end, brush ) {
	const dx = end.x - start.x
	const dz = end.z - start.z
	const fx = start.x - brush.x
	const fz = start.z - brush.z
	const a = dx * dx + dz * dz
	if ( a < 1e-12 ) return distanceSquared( start, brush ) <= brush.radius * brush.radius ? [ 0, 1 ] : null
	const b = 2 * ( fx * dx + fz * dz )
	const c = fx * fx + fz * fz - brush.radius * brush.radius
	const discriminant = b * b - 4 * a * c
	if ( discriminant < 0 ) return null
	const root = Math.sqrt( discriminant )
	const first = Math.max( 0, ( -b - root ) / ( 2 * a ) )
	const last = Math.min( 1, ( -b + root ) / ( 2 * a ) )
	return first <= last ? [ first, last ] : null
}

function pointOnSegment ( start, end, amount ) {
	return { x: start.x + ( end.x - start.x ) * amount, z: start.z + ( end.z - start.z ) * amount }
}

function samePoint ( first, second ) {
	return Math.abs( first.x - second.x ) < 1e-7 && Math.abs( first.z - second.z ) < 1e-7
}

// Returns the surviving continuous pieces after a circular brush sweeps over a path.
export function erasePolylineWithBrush ( points, brushPoints ) {
	if ( ! Array.isArray( points ) || points.length < 2 || !Array.isArray( brushPoints ) || brushPoints.length === 0 ) return []
	const pieces = []
	let activePiece = null
	for ( let index = 0; index + 1 < points.length; index ++ ) {
		const start = points[ index ]
		const end = points[ index + 1 ]
		const intervals = brushPoints.map( brush => intervalInsideCircle( start, end, brush ) ).filter( Boolean ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] )
		const merged = []
		for ( const interval of intervals ) {
			const previous = merged[ merged.length - 1 ]
			if ( previous && interval[ 0 ] <= previous[ 1 ] + 1e-7 ) previous[ 1 ] = Math.max( previous[ 1 ], interval[ 1 ] )
			else merged.push( interval.slice() )
		}
		const visible = []
		let cursor = 0
		for ( const [ cutStart, cutEnd ] of merged ) {
			if ( cutStart - cursor > 1e-7 ) visible.push( [ cursor, cutStart ] )
			cursor = Math.max( cursor, cutEnd )
		}
		if ( 1 - cursor > 1e-7 ) visible.push( [ cursor, 1 ] )
		if ( visible.length === 0 ) {
			if ( activePiece?.length > 1 ) pieces.push( activePiece )
			activePiece = null
			continue
		}
		for ( const [ pieceStart, pieceEnd ] of visible ) {
			const first = pointOnSegment( start, end, pieceStart )
			const last = pointOnSegment( start, end, pieceEnd )
			if ( activePiece && samePoint( activePiece[ activePiece.length - 1 ], first ) ) activePiece.push( last )
			else {
				if ( activePiece?.length > 1 ) pieces.push( activePiece )
				activePiece = [ first, last ]
			}
			if ( pieceEnd < 1 - 1e-7 ) {
				if ( activePiece.length > 1 ) pieces.push( activePiece )
				activePiece = null
			}
		}
	}
	if ( activePiece?.length > 1 ) pieces.push( activePiece )
	return pieces
}

export function circleIntersectsPolygon ( circle, polygon ) {
	if ( ! polygon?.length ) return false
	let inside = false
	for ( let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index ++ ) {
		const first = polygon[ index ]
		const second = polygon[ previous ]
		if ( ( first.z > circle.z ) !== ( second.z > circle.z ) && circle.x < ( second.x - first.x ) * ( circle.z - first.z ) / ( second.z - first.z ) + first.x ) inside = ! inside
	}
	if ( inside ) return true
	const radiusSquared = circle.radius * circle.radius
	for ( let index = 0; index < polygon.length; index ++ ) {
		const first = polygon[ index ]
		const second = polygon[ ( index + 1 ) % polygon.length ]
		const dx = second.x - first.x
		const dz = second.z - first.z
		const lengthSquared = dx * dx + dz * dz
		const amount = lengthSquared ? Math.max( 0, Math.min( 1, ( ( circle.x - first.x ) * dx + ( circle.z - first.z ) * dz ) / lengthSquared ) ) : 0
		if ( distanceSquared( circle, pointOnSegment( first, second, amount ) ) <= radiusSquared ) return true
	}
	return false
}
