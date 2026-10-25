function normalizeLayerName ( name ) {
	return String( name || 'ODA_MARKUP' ).trim() || 'ODA_MARKUP'
}

export function getDrawingLayerId ( name ) {
	return `layer:${encodeURIComponent( normalizeLayerName( name ).toLocaleLowerCase() )}`
}

export function getDrawingEntityGroupKey ({ key = 'handle', value, instancePath = [], role = 'entity' } = {}) {
	const identity = String( value ?? '' ).trim().toUpperCase()
	if ( ! identity ) return null
	const path = Array.isArray( instancePath ) ? instancePath.map( part => String( part ).trim().toUpperCase() ).filter(Boolean).join('/') : String(instancePath || '').trim().toUpperCase()
	return `${String(key)}:${identity}:path:${path}:role:${String(role || 'entity').toLowerCase()}`
}

export function ensureDrawingIdentity ( object, layerName = 'ODA_MARKUP' ) {
	if ( ! object ) return null
	const rootData = object.userData || ( object.userData = {} )
	const resolvedLayerName = normalizeLayerName( rootData.drawingLayerName || layerName )
	const layerId = rootData.drawingLayerId || getDrawingLayerId( resolvedLayerName )
	const entityId = rootData.drawingEntityId || rootData.trimSourceId || `entity:${ object.uuid }`
	object.traverse?.( child => {
		const data = child.userData || ( child.userData = {} )
		data.drawingLayerName = resolvedLayerName
		data.drawingLayerId = layerId
		data.drawingEntityId = entityId
	} )
	rootData.drawingLayerName = resolvedLayerName
	rootData.drawingLayerId = layerId
	rootData.drawingEntityId = entityId
	return { layerName: resolvedLayerName, layerId, entityId }
}

export function renewDrawingEntityIdentity ( object ) {
	if ( ! object ) return null
	const entityId = `entity:${ object.uuid }`
	object.traverse?.( child => {
		child.userData ||= {}
		child.userData.drawingEntityId = entityId
		delete child.userData.odaSavedEntityKey
	} )
	if ( object.userData ) object.userData.drawingEntityId = entityId
	return entityId
}

// Native blocks preserve disconnected CAD paths under one entity across saves.
export function restoreSavedDrawingEntities ( scene ) {
	const blockKey = name => String( name || '' ).match( /ODA_ENTITY_([a-f0-9]{32})/i )?.[ 1 ]?.toLowerCase()
	const assign = ( object, key ) => object.traverse( child => {
		child.userData.odaSavedEntityKey = key
		child.userData.drawingEntityId = `saved:${ key }`
	} )
	const normalizeHandle = value => String( value ?? '' ).trim().split( ':' ).pop().toUpperCase()
	const savedHandles = new Map()
	const visitNode = ( node, inheritedKey ) => {
		const key = blockKey( node?.name ) || inheritedKey
		const handle = normalizeHandle( node?.handle )
		if ( key && handle ) savedHandles.set( handle, key )
		for ( const child of node?.children || [] ) visitNode( child, key )
	}
	for ( const node of scene.userData?.cdaTree || [] ) visitNode( node )
	scene.traverse( object => {
		const handle = normalizeHandle( object.userData?.handle ?? object.userData?.extras?.handle )
		const key = blockKey( object.name ) || savedHandles.get( handle )
		if ( key ) assign( object, key )
	} )
}
