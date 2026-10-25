const LAYER_KEYS = new Set( [ 'layer', 'layername', 'dwglayer', 'cadlayer', 'drawinglayername' ] )
const TEXT_TYPE_KEYS = new Set( [ 'entitytype', 'objecttype', 'cadtype', 'dwgtype', 'type' ] )
const DRAWING_ENTITY_TYPE_KEYS = TEXT_TYPE_KEYS
const TEXT_TYPES = new Set( [ 'TEXT', 'MTEXT', 'DBTEXT', 'ANNOTATION' ] )
const GENERIC_ENTITY_TYPES = new Set( [ 'GROUP', 'LINESEGMENTS', 'MESH', 'OBJECT3D', 'POINTS', 'SPRITE' ] )

function getMetadataRecords ( object ) {
	const data = object?.userData || {}
	return [ data, data.dwg, data.cad, data.attributes, data.properties, data.metadata, data.extras ]
}

function readLayerValue ( value ) {
	if ( typeof value !== 'string' && typeof value !== 'number' ) return null
	return String( value ).trim() || null
}

export function getExplicitDrawingLayerName ( object ) {
	for ( const record of getMetadataRecords( object ) ) {
		if ( ! record || typeof record !== 'object' ) continue
		for ( const [ key, value ] of Object.entries( record ) ) {
			if ( ! LAYER_KEYS.has( key.toLowerCase().replace( /[^a-z]/g, '' ) ) ) continue
			const name = readLayerValue( value )
			if ( name ) return name
		}
	}
	return ''
}

export function isDrawingTextEntity ( object ) {
	if ( ! object ) return false
	if ( object.userData?.odaDrawingRole ) return object.userData.odaDrawingRole === 'text'
	if ( object.userData?.drawType === 'text' || typeof object.userData?.text === 'string' ) return true
	for ( const record of getMetadataRecords( object ) ) {
		if ( ! record || typeof record !== 'object' ) continue
		for ( const [ key, value ] of Object.entries( record ) ) {
			if ( ! TEXT_TYPE_KEYS.has( key.toLowerCase().replace( /[^a-z]/g, '' ) ) ) continue
			const type = String( value ).trim().toUpperCase().replace( /^(?:ACDB|ODDB)/, '' ).replace( /ENTITY$/, '' )
			if ( TEXT_TYPES.has( type ) ) return true
		}
	}
	return /(^|[^A-Z])(?:M?TEXT|ANNOTATION)(?:[_ -]?\d+)?$/i.test( String( object.name || '' ).trim() )
}

export function getExplicitDrawingEntityType ( object ) {
	for ( const record of getMetadataRecords( object ) ) {
		if ( ! record || typeof record !== 'object' ) continue
		for ( const [ key, value ] of Object.entries( record ) ) {
			if ( ! DRAWING_ENTITY_TYPE_KEYS.has( key.toLowerCase().replace( /[^a-z]/g, '' ) ) ) continue
			if ( typeof value !== 'string' || ! value.trim() ) continue
			const type = value.trim().toUpperCase().replace( /^(?:ACDB|ODDB)/, '' ).replace( /ENTITY$/, '' )
			if ( type && ! GENERIC_ENTITY_TYPES.has( type ) ) return type
		}
	}
	return ''
}

export function getDrawingLayerName ( object, inheritedLayer = '' ) {
	const explicitName = getExplicitDrawingLayerName( object )
	if ( explicitName ) return explicitName
	if ( object?.isGroup && object.name && object.children?.length ) {
		const name = object.name.trim()
		const generic = /ODA_ENTITY_[a-f0-9]{32}/i.test( name ) || /^(scene|root|model|world|gltf|untitled drawing)$/i.test( name ) || /\.(dwg|dxf)$/i.test( name )
		if ( name && ! generic ) return name
	}
	return inheritedLayer || ''
}
