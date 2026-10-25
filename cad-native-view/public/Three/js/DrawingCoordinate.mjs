const NUMBER = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)'
const finitePoint = point => Number.isFinite(point.x) && Number.isFinite(point.z) ? point : null

export function parseDrawingCoordinate ( input, anchor = null, policy = {} ) {
	const value = String( input ).trim()
	if (policy.directDistance && anchor && new RegExp(`^${NUMBER}$`).test(value)) { const d=Number(value),v=policy.direction,l=Math.hypot(v?.x||0,v?.z||0);return d>0&&l>0?finitePoint({x:anchor.x+d*v.x/l,z:anchor.z+d*v.z/l}):null }
	const polar = value.match( new RegExp( `^@?(${ NUMBER })<(${ NUMBER })$`, 'i' ) )
	if ( polar ) {
		if ( ! anchor ) return null
		const distance = Number( polar[ 1 ] )
		const angle = Number( polar[ 2 ] ) * Math.PI / 180
        return finitePoint({
			x: anchor.x + Math.cos( angle ) * distance,
			z: anchor.z + Math.sin( angle ) * distance
        })
	}

	const cartesian = value.match( new RegExp( `^([@#])?(${ NUMBER }),\\s*(${ NUMBER })$`, 'i' ) )
	if ( ! cartesian ) return null
	const point = { x: Number( cartesian[ 2 ] ), z: Number( cartesian[ 3 ] ) }
	if ( cartesian[ 1 ] === '@' || !cartesian[1] && policy.origin === 'dynamic' && policy.relative !== false && anchor ) {
		if ( ! anchor ) return null
		point.x += anchor.x
		point.z += anchor.z
	}
    return finitePoint(point)
}

// Native DWG XY maps to Three (-X, Z). Keep parsing in CAD coordinates and
// perform the axis conversion only at the viewport boundary.
export function parseDrawingWorldCoordinate (input, anchor = null, policy = {}) {
  const point = parseDrawingCoordinate(input, anchor ? { x: -anchor.x, z: anchor.z } : null, {...policy,direction:policy.direction?{x:-policy.direction.x,z:policy.direction.z}:null})
  return point ? { x: -point.x, z: point.z } : null
}

export function drawingCadAngle (start, end) {
  return Math.atan2(end.z - start.z, start.x - end.x) * 180 / Math.PI
}
