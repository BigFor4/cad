const priority = {
	intersection: 0,
	apparentIntersection: 0,
	endpoint: 1,
	midpoint: 2,
	center: 3,
	quadrant: 3,
	node: 3,
	insertion: 3,
	geometricCenter: 4,
	perpendicular: 5,
	tangent: 5,
	extension: 6,
	parallel: 7,
	nearest: 8
}
const exactPointTypes = new Set( [ 'endpoint', 'midpoint', 'center', 'quadrant', 'geometricCenter', 'node', 'insertion' ] )

export function preferSnapCandidate ( current, candidate, aperture ) {
	if ( ! candidate || ! Number.isFinite( candidate.distance ) || candidate.distance > aperture ) return current
	const candidatePriority = priority[ candidate.type ] ?? 9
	const candidateIsExactPoint = exactPointTypes.has( candidate.type ) && candidate.distance <= 2
	const currentIsExactPoint = current && exactPointTypes.has( current.type ) && current.distance <= 2
	// In dense CAD drawings an unrelated apparent/intersection snap can sit a
	// few pixels from the cursor and steal a visibly marked circle quadrant.
	// When the cursor is on an explicit geometric marker, honor that point.
	if ( candidateIsExactPoint && ( ! currentIsExactPoint || candidate.distance <= current.distance + 0.75 ) ) return { ...candidate, priority: candidatePriority }
	if ( currentIsExactPoint && ! candidateIsExactPoint ) return current
	if ( ! current || candidatePriority < current.priority || ( candidatePriority === current.priority && candidate.distance < current.distance ) ) {
		return { ...candidate, priority: candidatePriority }
	}
	return current
}

export function getPerpendicularSnapPoint(anchor,start,end) {
 const dx=end.x-start.x,dz=end.z-start.z,length=dx*dx+dz*dz
 if(!length)return null
 const t=((anchor.x-start.x)*dx+(anchor.z-start.z)*dz)/length
 return {x:start.x+t*dx,y:start.y||0,z:start.z+t*dz}
}
export function resolveDrawingSnap({candidates,excludedIds=new Set(),enabledModes={},aperture=13}) {
 let selected=null
 for(const candidate of candidates)if(!excludedIds.has(candidate.sourceId)&&enabledModes[candidate.type]!==false)selected=preferSnapCandidate(selected,candidate,aperture)
 return selected
}
export function getTrackingSnapPoints(anchor,cursor) {
 return [{x:cursor.x,y:anchor.y||0,z:anchor.z},{x:anchor.x,y:anchor.y||0,z:cursor.z}]
}
