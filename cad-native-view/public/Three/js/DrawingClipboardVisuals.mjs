// Three.js clones share textures and omit render callbacks. Keep pasted text
// pixels and measurement anchors independent from their source entities.
export function detachDrawingClipboardVisuals( source, clone ) {
	const pairs = new Map();
	const collect = ( original, copy ) => {
		pairs.set( original, copy );
		for ( let i = 0; i < original.children.length; i ++ ) collect( original.children[ i ], copy.children[ i ] );
	};
	collect( source, clone );
	const textures = new Map();
	for ( const [ original, copy ] of pairs ) {
		if ( original.userData.odaMergedRender ) {
			copy.removeFromParent();
			continue;
		}
		copy.onBeforeRender = original.onBeforeRender;
		copy.userData = { ...original.userData };
		const data = original.userData.editData;
		if ( data ) copy.userData.editData = {
			...data,
			points: data.points?.map( point => point.clone() ),
			...( data.measureLabels && { measureLabels: data.measureLabels.map( entry => ( { ...entry, label: pairs.get( entry.label ) } ) ) } )
		};
		if ( original.userData.measureSegment ) {
			const segment = original.userData.measureSegment;
			copy.userData.measureSegment = { start: segment.start.clone(), finish: segment.finish.clone() };
		}
		if ( original.odaMergedRecord ) {
			const record = original.odaMergedRecord;
			copy.visible = record.visible !== false;
			const originalMaterials = original.odaMergedOriginalMaterial || original.material;
			const copies = ( Array.isArray( originalMaterials ) ? originalMaterials : [ originalMaterials ] ).map( material => material.clone() );
			const colors = record.renderObject?.geometry?.getAttribute( 'odaSourceColor' );
			if ( colors && record.vertexCount > 0 ) for ( const material of copies ) material.color?.fromBufferAttribute( colors, record.vertexOffset );
			copy.material = Array.isArray( originalMaterials ) ? copies : copies[ 0 ];
		}
		const materials = Array.isArray( copy.material ) ? copy.material : copy.material ? [ copy.material ] : [];
		const detached = materials.map( material => {
			const canvas = material.map?.image;
			if ( ! canvas?.getContext || ! canvas.ownerDocument ) return material;
			const result = material.clone();
			if ( ! textures.has( material.map ) ) {
				const image = canvas.ownerDocument.createElement( 'canvas' );
				image.width = canvas.width;
				image.height = canvas.height;
				image.getContext( '2d' ).drawImage( canvas, 0, 0 );
				const texture = material.map.clone();
				texture.source = new material.map.source.constructor( image );
				texture.needsUpdate = true;
				textures.set( material.map, texture );
			}
			result.map = textures.get( material.map );
			return result;
		} );
		if ( materials.length ) copy.material = Array.isArray( copy.material ) ? detached : detached[ 0 ];
	}
	return clone;
}
