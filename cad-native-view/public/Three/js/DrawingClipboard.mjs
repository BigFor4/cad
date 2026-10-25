export function getClipboardPasteOffset ( bounds, ratio = 0.1, destination = null ) {
	if ( ! bounds || ! bounds.min || ! bounds.max ) return { x: 0, z: 0 }
	if ( Number.isFinite( destination?.x ) && Number.isFinite( destination?.z ) ) {
		return {
			x: destination.x - ( bounds.min.x + bounds.max.x ) / 2,
			z: destination.z - ( bounds.min.z + bounds.max.z ) / 2
		}
	}
	const width = Math.abs( bounds.max.x - bounds.min.x )
	const depth = Math.abs( bounds.max.z - bounds.min.z )
	return { x: 0, z: Math.max( width, depth, 0.000001 ) * ratio }
}
