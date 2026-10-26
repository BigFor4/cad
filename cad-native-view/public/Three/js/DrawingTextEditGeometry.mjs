export function hasTextBoxResized( initial, current, tolerance = 1 ) {
	return Math.abs( current.width - initial.width ) > tolerance ||
		Math.abs( current.height - initial.height ) > tolerance;
}

export function getTextBoxResizeEndpoint( bounds, startScreen, endScreen ) {
	return {
		x: endScreen.x < startScreen.x ? bounds.left : bounds.right,
		y: endScreen.y < startScreen.y ? bounds.top : bounds.bottom
	};
}

export function getTextBoxResizeEndpointIfResized( initial, current, bounds, startScreen, endScreen ) {
	if ( ! hasTextBoxResized( initial, current ) ) return null;
	return getTextBoxResizeEndpoint( bounds, startScreen, endScreen );
}

export function resizeTextBoxBounds( bounds, gripIndex, point, minimumSize = 0.001 ) {
	let { minX, maxX, minZ, maxZ } = bounds;
	if ( [ 0, 3, 7 ].includes( gripIndex ) ) minX = Math.min( point.x, maxX - minimumSize );
	if ( [ 1, 2, 5 ].includes( gripIndex ) ) maxX = Math.max( point.x, minX + minimumSize );
	if ( [ 0, 1, 4 ].includes( gripIndex ) ) minZ = Math.min( point.z, maxZ - minimumSize );
	if ( [ 2, 3, 6 ].includes( gripIndex ) ) maxZ = Math.max( point.z, minZ + minimumSize );
	return { minX, maxX, minZ, maxZ };
}

// Native MTEXT reads left-to-right along local -X and top-to-bottom along -Z.
export function textFrameAttachment(data, edits = {}) {
 const justify=edits.justify ?? data.nativeTextPropertyEdits?.justify ?? data.nativeTextProperties?.properties?.find(p=>p.nativeKey==='justify')?.nativeValue
 const pair=typeof justify==='string'?justify.split(':').map(Number):[justify?.horizontal,justify?.vertical]
 const fromText=Number.isFinite(pair[0]) && Number.isFinite(pair[1]) ? (pair[1]===3?0:pair[1]===2?3:6)+Math.min(pair[0],2)+1 : 1
 const value=Number(edits.attachment ?? data.nativeTextPropertyEdits?.attachment ?? data.nativeTextProperties?.properties?.find(p=>p.nativeKey==='attachment')?.nativeValue ?? fromText)
 return value>=1 && value<=9 ? value : 1
}
export function textFrameAnchor(points, attachment) {
 const minX=Math.min(points[0].x,points[1].x),maxX=Math.max(points[0].x,points[1].x)
 const minZ=Math.min(points[0].z,points[1].z),maxZ=Math.max(points[0].z,points[1].z)
 const horizontal=((attachment-1)%3)/2,vertical=Math.floor((attachment-1)/3)/2
 return {x:maxX-(maxX-minX)*horizontal,y:0,z:maxZ-(maxZ-minZ)*vertical}
}
// A paragraph can grow vertically when it wraps. Keep its attachment fixed and
// enlarge a too-small frame rather than leaving the first line outside it.
export function fitTextFrameToGlyphs(points, bounds, attachment) {
 const anchor=textFrameAnchor(points,attachment),h=((attachment-1)%3)/2,v=Math.floor((attachment-1)/3)/2
 const width=Math.max(Math.abs(points[1].x-points[0].x),bounds.max.x-bounds.min.x)
 const height=Math.max(Math.abs(points[1].z-points[0].z),bounds.max.z-bounds.min.z)
 return [
  {...points[0],x:Math.min(anchor.x-(1-h)*width,bounds.min.x),y:0,z:Math.min(anchor.z-(1-v)*height,bounds.min.z)},
  {...points[1],x:Math.max(anchor.x+h*width,bounds.max.x),y:0,z:Math.max(anchor.z+v*height,bounds.max.z)}
 ]
}

export function textJustification(horizontal,vertical) {
 const rows=[['Top',3],['Middle',2],['Bottom',1],['Baseline',0]],columns=[['left',0],['center',1],['right',2]]
 const options=rows.flatMap(([row,v])=>columns.map(([column,h])=>({label:`${row} ${column}`,value:`${h}:${v}`})))
 const value=`${horizontal}:${vertical}`
 return {value,label:options.find(o=>o.value===value)?.label || ({3:'Aligned',4:'Middle',5:'Fit'}[horizontal] || 'Left'),options}
}
export function normalizeTextJustifyProperty(property) {
 if(property.nativeKey!=='justify')return property
 const pair=typeof property.nativeValue==='string'?property.nativeValue.split(':').map(Number):[property.nativeValue?.horizontal,property.nativeValue?.vertical]
 if(!pair.every(Number.isFinite))return property
 const value=textJustification(...pair)
 return {...property,value:value.label,nativeValue:value.value,options:value.options,editor:'select',editable:true,readOnly:false,supported:true}
}
