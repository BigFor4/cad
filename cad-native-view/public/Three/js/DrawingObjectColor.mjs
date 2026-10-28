import { Color, SRGBColorSpace } from '../build/three.module.js';
import { isDrawingTextEntity } from './DrawingLayerMetadata.mjs';

export function getDrawingObjectColor( root ) {
	const explicit = root?.userData?.textColor || root?.userData?.lineColor;
	if ( explicit ) return explicit;
	let result = null;
	root?.traverse( object => {
		if ( result || object.userData?.textBoxFrame ) return;
		const materials = object.odaMergedOriginalMaterial || object.material;
		const material = Array.isArray( materials ) ? materials[ 0 ] : materials;
		if ( ! material?.color ) return;
		const color = material.color.clone();
		const record = object.odaMergedRecord;
		const source = record?.renderObject?.geometry?.getAttribute( 'odaSourceColor' );
		if ( source ) color.fromBufferAttribute( source, record.vertexOffset );
		const vertices = object.geometry?.getAttribute( 'color' );
		if ( material.vertexColors && vertices ) color.multiply( new Color().fromBufferAttribute( vertices, object.geometry.index?.getX( 0 ) || 0 ) );
		result = `#${ color.getHexString() }`;
	} );
	return result || '#ffffff';
}

export function setDrawingObjectColor( root, value ) {

	const alpha = /^#[\da-f]{8}$/i.test(value) ? parseInt(value.slice(7),16)/255 : null;
	value = alpha === null ? value : value.slice(0,7);
	const color = new Color( value );
	const hex = color.getHex();
	const rootIsText = isDrawingTextEntity( root );
	const recoloredCanvases = new Set();
	root.traverse( object => {
		const isFrame = object.userData?.textBoxFrame;
		const isText = ! isFrame && ( rootIsText || isDrawingTextEntity( object ) || object.isSprite || object.userData?.markupTextOutline );
		object.userData.color = value;
		if(alpha !== null){object.userData.opacity=alpha;object.userData.textOpacity=alpha*100;}
		if ( isText ){object.userData.textColor = value;if(object.userData.richText)object.userData.richText={...object.userData.richText,paragraphs:object.userData.richText.paragraphs.map(p=>({...p,runs:p.runs.map(r=>({...r,color:value}))}))};}
		else object.userData.lineColor = value;
		object.odaMergedRecord?.setColor( value );
		const wasArray = Array.isArray( object.material );
		const materials = ( wasArray ? object.material : object.material ? [ object.material ] : [] ).map( material => material.clone() );
		if ( materials.length ) object.material = wasArray ? materials : materials[ 0 ];
		if ( object.odaMergedOriginalMaterial ) {
			const original = object.odaMergedOriginalMaterial;
			const copies = ( Array.isArray( original ) ? original : [ original ] ).map( material => {
				const copy = material.clone();
				copy.vertexColors = false;
				copy.color?.set( color );
				return copy;
			} );
			object.odaMergedOriginalMaterial = Array.isArray( original ) ? copies : copies[ 0 ];
		}
		for ( const material of materials ) {
			if(alpha !== null){material.opacity=alpha;material.transparent=alpha<1||isText;}
			material.vertexColors = false;
			const canvas = isText && material.map?.image;
			if ( canvas?.getContext ) {
				// Glyph color is baked into the texture. Tinting it multiplies the old
				// color, so replace RGB while preserving the antialiased alpha mask.
				if ( ! recoloredCanvases.has( canvas ) ) {
					const context = canvas.getContext( '2d' );
					const pixels = context.getImageData( 0, 0, canvas.width, canvas.height );
					for ( let index = 0; index < pixels.data.length; index += 4 ) {
						if ( pixels.data[ index + 3 ] === 0 ) continue;
						pixels.data[ index ] = ( hex >> 16 ) & 255;
						pixels.data[ index + 1 ] = ( hex >> 8 ) & 255;
						pixels.data[ index + 2 ] = hex & 255;
					}
					context.putImageData( pixels, 0, 0 );
					recoloredCanvases.add( canvas );
				}
				material.map.colorSpace = SRGBColorSpace;
				material.map.needsUpdate = true;
				material.color?.set( 0xffffff );
			} else material.color?.set( isFrame && object.visible ? 0xff7a00 : color );
			material.needsUpdate = true;
		}
	} );

}
