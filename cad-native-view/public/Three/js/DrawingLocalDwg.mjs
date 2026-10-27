import { BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, ShapeGeometry } from '../build/three.module.js'
import { SVGLoader } from '../examples/jsm/loaders/SVGLoader.js'
import { loadDrawingOutlineFont } from './DrawingPdfText.mjs'
import { resolveDrawingFontStyle } from './TextFontFamilies.mjs'
import { decimalDrawingHandle } from './DrawingNativeHandles.mjs'
import { nativeRectangleStroke, nativeWidePolylineGeometry } from './DrawingNativeGeometry.mjs'
import { createNativeCurveReader } from './DrawingNativeCurves.mjs'
import { yieldDrawingTask } from './DrawingYield.mjs'

const close = value => value?.delete?.()
const xyz = point => ['x', 'y', 'z'].map(axis => typeof point[axis] === 'function' ? point[axis]() : point[axis])

// Repeated labels share the vectorization, but keep independent geometry and
// source handles for selection/export. Restrict this to ordinary DBText: fields
// and fitted/aligned text can depend on the individual entity's context.
export function nativeTextReuseDescriptor (text) {
  if (!text.isDefaultAlignment() || text.hasFields?.()) return null
  const content = String(text.textString())
  if (content.includes('%<')) return null
  let position, normal, style, handle
  try {
    position = text.position(); normal = text.normal(); style = text.textStyle(); handle = style.getHandle()
    const origin = xyz(position)
    const basis = [String(handle.ascii()), content, text.height(), text.widthFactor(), text.rotation(), text.oblique(), text.thickness(), text.isMirroredInX(), text.isMirroredInY(), xyz(normal)]
    if (!origin.every(Number.isFinite)) return null
    return { origin, basis }
  } finally { for (const value of [handle, style, normal, position]) close(value) }
}

export function nativeMTextReuseDescriptor (text) {
  const number = value => Number(value?.value ?? value)
  if (text.hasFields?.() || text.backgroundFillOn() || number(text.getColumnType()) !== 0) return null
  const content = String(text.contents())
  if (content.includes('%<')) return null
  let position, normal, direction, style, handle
  try {
    position = text.location(); normal = text.normal(); direction = text.direction()
    style = text.textStyle(); handle = style.getHandle()
    const origin = xyz(position)
    const basis = [String(handle.ascii()), content, text.textHeight(), text.width(), text.height(), number(text.attachment()), number(text.flowDirection()), number(text.lineSpacingStyle()), text.lineSpacingFactor(), text.rotation(), xyz(normal), xyz(direction), text.showBorders()]
    if (!origin.every(Number.isFinite)) return null
    return { origin, basis }
  } finally { for (const value of [handle, style, direction, normal, position]) close(value) }
}

// Invert the native SVG projection, then use the same CAD -> Three axes and
// units as the DWG writer. Calibration geometry lives only in the temporary DB.
export function drawingSvgToWorldMatrix (origin, xEnd, yEnd, bounds, units) {
  const [min, max] = bounds, dx = max[0] - min[0], dy = max[1] - min[1]
  const a = (xEnd[0] - origin[0]) / dx, b = (xEnd[1] - origin[1]) / dx
  const c = (yEnd[0] - origin[0]) / dy, d = (yEnd[1] - origin[1]) / dy
  if (![a, b, c, d, units].every(Number.isFinite) || !(units > 0) || Math.abs(a * d - b * c) < 1e-15) throw new Error('Cannot determine the DWG vector projection.')
  const projection = new Matrix4().set(a, c, 0, origin[0] - a * min[0] - c * min[1], b, d, 0, origin[1] - b * min[0] - d * min[1], 0, 0, 1, 0, 0, 0, 0, 1)
  return new Matrix4().set(-1 / units, 0, 0, 0, 0, 0, 1 / units, 0, 0, 1 / units, 0, 0, 0, 0, 0, 1).multiply(projection.invert())
}

// Native widths survive block insertion transforms; a one-pixel WebGL line
// cannot represent the filled body of a CAD polyline.
export function nativeBlockWidthMeshes (appearance, root, records, metadata, units) {
  const result = []
  const resolve = (entry, parent) => {
    const layer = entry.layer === '0' ? parent.layer : entry.layer
    const source = appearance.layers[layer], index = entry.colorIndex === 256 ? source?.colorIndex : entry.colorIndex
    const color = index === 0 ? parent.color : index === 7 ? 0xffffff : entry.colorIndex === 256 ? source?.color : entry.color
    return { layer, color: color ?? 0xffffff }
  }
  const visit = (entry, matrix, parent, stack = new Set()) => {
    const context = resolve(entry, parent)
    if (entry.block && entry.blockTransform && !stack.has(entry.block)) {
      const transform = matrix.clone().multiply(new Matrix4().fromArray(entry.blockTransform)), next = new Set(stack).add(entry.block)
      for (const child of records.get(entry.block) || []) visit(child, transform, context, next)
    } else if (entry.polyline?.width > 0) {
      const geometry = nativeRectangleStroke(entry.polyline) || nativeWidePolylineGeometry(entry.polyline)
      if (!geometry) return
      const u = entry.polyline.units || units
      geometry.translate(0, 0, entry.polyline.points[0][2]).applyMatrix4(new Matrix4().set(-1/u,0,0,0,0,0,1/u,0,0,1/u,0,0,0,0,0,1).multiply(matrix))
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: context.color, side: 2, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))
      mesh.userData = { ...metadata, nativeWideStroke: true }
      mesh.name = `Native wide polyline ${metadata.handle}`
      result.push(mesh)
    }
  }
  visit(root, new Matrix4(), { layer: root.layer, color: 0xffffff })
  return result
}

const inherited = (node, name, fallback) => {
  for (let current = node; current?.getAttribute; current = current.parentNode) {
    // ODA puts unquoted TTF filenames (with dots) in inline CSS. CSSOM
    // rejects those family values, so retain the raw declaration as well.
    const declaration = (current.getAttribute('style') || '').split(';').find(value => value.slice(0, value.indexOf(':')).trim().toLowerCase() === name)
    const inline = declaration?.slice(declaration.indexOf(':') + 1).trim()
    const value = current.style?.getPropertyValue(name) || inline || current.getAttribute(name)
    if (value) return value
  }
  return fallback
}

async function textPaths (xml) {
  // ODA emits positioned SVG text runs for TTF fonts and vector paths for SHX.
  // Convert TTF runs to outlines as well: no canvas texture or image underlay.
  for (const text of [...xml.querySelectorAll('text')]) {
    if (text.querySelector('tspan')) throw new Error('This DrawingWeb SVG build emits unsupported nested text spans.')
    const family = inherited(text, 'font-family', 'Arial').split(',')[0].replace(/['"]/g, '').trim()
    const resolved = resolveDrawingFontStyle(family)
    const style = { fontFamily: resolved?.fontFamily || 'Arial', fontWeight: inherited(text, 'font-weight', resolved?.fontWeight || 'normal'), fontStyle: inherited(text, 'font-style', resolved?.fontStyle || 'normal') }
    const font = await loadDrawingOutlineFont(style)
    const size = Number.parseFloat(inherited(text, 'font-size', '12'))
    const value = text.textContent || '', advance = font.getAdvanceWidth(value, size)
    const anchor = inherited(text, 'text-anchor', 'start')
    const x = Number.parseFloat(text.getAttribute('x') || 0) - (anchor === 'middle' ? advance / 2 : anchor === 'end' ? advance : 0)
    const y = Number.parseFloat(text.getAttribute('y') || 0)
    const path = xml.createElementNS('http://www.w3.org/2000/svg', 'path')
    for (const attribute of [...text.attributes]) if (!['x', 'y', 'font-size', 'font-family'].includes(attribute.name)) path.setAttribute(attribute.name, attribute.value)
    path.setAttribute('d', font.getPath(value, x, y, size).toPathData(6))
    path.setAttribute('stroke', 'none')
    path.setAttribute('data-dwg-text', 'true')
    text.replaceWith(path)
  }
}

export async function drawingSvgGeometry (svg, transform, metadata, markerColor) {
  const xml = new DOMParser().parseFromString(svg, 'image/svg+xml')
  if (xml.querySelector('parsererror')) throw new Error('DrawingWeb returned invalid SVG geometry.')
  if (xml.querySelector('image')) throw new Error('This drawing needs raster image resources; direct DWG import cannot discard them.')
  for (const node of [...xml.querySelectorAll('[stroke]')]) if (node.getAttribute('stroke') === markerColor) node.remove()
  await textPaths(xml)
  const parsed = new SVGLoader().parse(new XMLSerializer().serializeToString(xml)), buckets = new Map()
  const add = (kind, color, geometry, role) => {
    if (!geometry?.getAttribute('position')?.count) { geometry?.dispose(); return }
    geometry.applyMatrix4(transform)
    const key = `${kind}:${color}:${role || ''}`
    if (!buckets.has(key)) buckets.set(key, { kind, color, role, positions: [], indices: kind === 'Mesh' ? [] : null })
    const { positions, indices } = buckets.get(key), attribute = geometry.getAttribute('position'), index = geometry.index
    const offset = positions.length / 3
    // Keep ShapeGeometry's shared vertices. Expanding every triangle duplicates
    // glyph coordinates before cloning repeated labels and building GPU batches.
    if (indices) {
      for (let i = 0; i < attribute.count; i++) positions.push(attribute.getX(i), attribute.getY(i), attribute.getZ(i))
      for (let i = 0; i < (index?.count ?? attribute.count); i++) indices.push(offset + (index ? index.getX(i) : i))
    } else {
      for (let i = 0; i < (index?.count ?? attribute.count); i++) {
        const j = index ? index.getX(i) : i
        positions.push(attribute.getX(j), attribute.getY(j), attribute.getZ(j))
      }
    }
    geometry.dispose()
  }
  for (const path of parsed.paths) {
    const style = path.userData.style, node = path.userData.node
    const role = node.getAttribute('data-dwg-text') ? 'text' : metadata.dwgBackgroundFill && ['polygon', 'rect'].includes(node.nodeName) && style.fill !== 'none' ? 'background' : metadata.odaDrawingRole
    if (style.fill && style.fill !== 'none' && Number(style.fillOpacity ?? 1) > 0) {
      const shapes = SVGLoader.createShapes(path)
      if (shapes.length) add('Mesh', style.fill, new ShapeGeometry(shapes, 6), role)
    }
    if (style.stroke && style.stroke !== 'none' && Number(style.strokeOpacity ?? 1) > 0) {
      const positions = []
      for (const subpath of path.subPaths) {
        const points = subpath.getPoints(24)
        for (let i = 1; i < points.length; i++) positions.push(points[i - 1].x, points[i - 1].y, 0, points[i].x, points[i].y, 0)
      }
      if (role !== 'background') add('LineSegments', style.stroke, new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)), role)
    }
  }
  return [...buckets.values()].map(bucket => {
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(bucket.positions, 3))
    if (bucket.indices) geometry.setIndex(bucket.indices)
    const material = bucket.kind === 'Mesh' ? new MeshBasicMaterial({ color: bucket.color, side: 2, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }) : new LineBasicMaterial({ color: bucket.color, toneMapped: false })
    const object = bucket.kind === 'Mesh' ? new Mesh(geometry, material) : new LineSegments(geometry, material)
    object.name = `${metadata.entityType} ${metadata.handle}`
    object.userData = { ...metadata, ...(bucket.role ? { odaDrawingRole: bucket.role } : {}) }
    return object
  })
}

// Freshly written DWGs can retain the unset +/-1e20 header extents. Recover
// from native entities rather than placing calibration markers at infinity.
export function nativeModelSpaceExtents(pDb,Module) {
 const valid=(min,max)=>[...min,...max].every(v=>Number.isFinite(v)&&Math.abs(v)<1e19)&&min.every((v,i)=>v<=max[i])
 const a=pDb.getEXTMIN(),b=pDb.getEXTMAX();let min=xyz(a),max=xyz(b);close(a);close(b)
 if(valid(min,max))return {min,max}
 min=[Infinity,Infinity,Infinity];max=[-Infinity,-Infinity,-Infinity]
 const id=pDb.getModelSpaceId(),opened=id.safeOpenObject(0,false),record=Module.OdDbBlockTableRecord.cast(opened),iterator=record.newIterator()
 try{
  for(iterator.start();!iterator.done();iterator.step()){
   const entityId=iterator.objectId(),source=entityId.safeOpenObject(0,false),entity=Module.OdDbEntity.cast(source),bounds=new Module.OdGeExtents3d();let low,high
   try{
    const status=entity.getGeomExtents(bounds)
    if(status!==undefined&&Number(status?.value??status)!==0)continue
    low=bounds.minPoint();high=bounds.maxPoint();const lo=xyz(low),hi=xyz(high)
    if(valid(lo,hi))for(let i=0;i<3;i++){min[i]=Math.min(min[i],lo[i]);max[i]=Math.max(max[i],hi[i])}
   }finally{for(const value of [high,low,bounds,entity,source,entityId])close(value)}
  }
 }finally{for(const value of [iterator,record,opened,id])close(value)}
 if(!valid(min,max))throw new Error('The DWG contains no readable Model Space bounds.')
 return {min,max}
}

export async function readLocalDwgScene ({ Module, appCore, pDb }, filename, appearance, units, onStatus = () => {}) {
  const started = performance.now(), stats = { svgExports: 0, svgExportMs: 0, svgGeometryMs: 0, svgTypes: {}, nativeEntities: 0, reusedBlocks: 0, reusedTexts: 0 }, blockCache = new Map(), nativePaths = createNativeCurveReader(appearance)
  const records = new Map()
  for (const entry of Object.values(appearance.entries)) {
    if (!records.has(entry.record)) records.set(entry.record, [])
    records.get(entry.record).push(entry)
  }
  const scene = new Group(), entities = [], markers = [], layers = [], definitionPoints = [], fs = globalThis.FS
  scene.name = filename
  scene.userData.dwgLocalImport = true
  scene.userData.dwgUnrenderedNativeHandles = []
  let recordId, opened, record, iterator
  const {min,max} = nativeModelSpaceExtents(pDb,Module)
  // The editor uses a top view. Keep the original native entity as the export
  // source even when its display projection contains elevation offsets.
  const span = Math.max(max[0] - min[0], max[1] - min[1], 1)
  if (![...min, ...max].every(Number.isFinite)) throw new Error('The DWG has invalid Model Space extents.')
  scene.userData.dwgTopProjection = true
  if (max[0] - min[0] < span * 1e-6) max[0] = min[0] + span
  if (max[1] - min[1] < span * 1e-6) max[1] = min[1] + span
  // Pick an unused marker color, so removal cannot hide real drawing geometry.
  const colors = new Set(Object.values(appearance.entries).flatMap(entry => [entry.color, ...(entry.inlinePalette || []).map(p => p.color)]))
  for (const layer of Object.values(appearance.layers)) colors.add(layer.color)
  let marker = 0x123456
  while (colors.has(marker)) marker++
  const markerColor = `rgb(${marker >> 16 & 255},${marker >> 8 & 255},${marker & 255})`
  const output = '/assets/oda-local-view.svg'
  try {
    recordId = pDb.getModelSpaceId(); opened = recordId.safeOpenObject(1, false)
    record = Module.OdDbBlockTableRecord.cast(opened); iterator = record.newIterator()
    const tableId = pDb.getLayerTableId(), tableObject = tableId.safeOpenObject(1, false), table = Module.OdDbLayerTable.cast(tableObject)
    try {
      // A viewport must also show non-plotting layers such as Defpoints. SVG
      // export normally excludes them; adjust only this disposable database.
      for (const name of Object.keys(appearance.layers)) {
        const value = new Module.OdString(name), source = table.getAt1(value, 1, false), layer = Module.OdDbLayerTableRecord.cast(source)
        close(value)
        const state = { source, layer, name, off: layer.isOff(), frozen: layer.isFrozen(), plot: layer.isPlottable() }
        layers.push(state)
        layer.setIsOff(false); layer.setIsFrozen(false); layer.setIsPlottable(true)
        if (name.toLowerCase() === 'defpoints') {
          let temporaryName = '__ODA_VIEW_Defpoints'
          while (appearance.layers[temporaryName]) temporaryName += '_'
          const renamed = new Module.OdString(temporaryName)
          try { layer.setName(renamed) } finally { close(renamed) }
        }
      }
    } finally { close(table); close(tableObject); close(tableId) }
    for (const [handle, entry] of Object.entries(appearance.entries)) {
      // Dimension definition points are editing controls, not dimension lines.
      // They must remain excluded while real Defpoints curves are displayed.
      if (/Dimension$/.test(entry.type)) {
        const zero = new Module.OdDbHandle(), nativeHandle = zero.add(Number(handle)), sourceId = pDb.getOdDbObjectId(nativeHandle, false, 0), source = sourceId.safeOpenObject(0, false)
        const dimension = Module.OdDbDimension.cast(source)
        let id, object, block, points
        try {
          id = dimension.dimBlockId(); if (id.isNull()) continue; object = id.safeOpenObject(0, false)
          block = Module.OdDbBlockTableRecord.cast(object); points = block.newIterator()
          for (points.start(); !points.done(); points.step()) {
            const pointId = points.objectId(), pointObject = pointId.safeOpenObject(1, false), point = Module.OdDbEntity.cast(pointObject)
            close(pointId)
            if (String(point.isA().name()) === 'AcDbPoint') {
              definitionPoints.push({ point, pointObject, visibility: point.visibility() })
              point.setVisibility(1, false)
            } else { close(point); close(pointObject) }
          }
        } finally { close(points); close(block); close(object); close(id); close(dimension); close(source); close(sourceId); close(nativeHandle); close(zero) }
      }
    }
    for (iterator.start(); !iterator.done(); iterator.step()) {
      const id = iterator.objectId(), source = id.safeOpenObject(1, false), entity = Module.OdDbEntity.cast(source)
      close(id)
      const handleObject = entity.getDbHandle()
      const handle = decimalDrawingHandle(handleObject.ascii())
      close(handleObject)
      entities.push({ source, entity, handle, visibility: entity.visibility() })
      entity.setVisibility(1, false)
    }
    // Keep the same extents in every export. Two native marker axes provide an
    // exact inverse projection, including the SVG exporter's margins and scale.
    for (const end of [[max[0], min[1], min[2]], [min[0], max[1], min[2]]]) {
      const line = Module.OdDbLine.createObject(), a = new Module.OdGePoint3d(...min), b = new Module.OdGePoint3d(...end), color = new Module.OdCmColor()
      try {
        line.setDatabaseDefaults(pDb, true)
        line.setStartPoint(a); line.setEndPoint(b)
        color.setRGB(marker >> 16 & 255, marker >> 8 & 255, marker & 255)
        line.setColor(color)
        line.setLinetype(new Module.OdString('Continuous'), false)
        const id = record.appendOdDbEntity(line)
        markers.push({ line, id })
      } finally { close(a); close(b); close(color) }
    }
    console.info('[DWG load] Calibrating vector projection', entities.length)
    stats.sourceEntities = entities.length
    onStatus('Preparing DWG vector projection')
    await yieldDrawingTask()
    appCore.ZoomExtents()
    appCore.exportSvg(output)
    console.info('[DWG load] Projection ready')
    const calibration = new DOMParser().parseFromString(fs.readFile(output, { encoding: 'utf8' }), 'image/svg+xml')
    const axes = [...calibration.querySelectorAll('polyline')].filter(node => inherited(node, 'stroke') === markerColor).map(node => node.getAttribute('points').trim().split(/[\s,]+/).map(Number))
    if (axes.length !== 2 || axes.some(axis => axis.length !== 4)) throw new Error('The DWG layout did not expose both native calibration axes.')
    const matrix = drawingSvgToWorldMatrix(axes[0].slice(0, 2), axes[0].slice(2), axes[1].slice(2), [min, max], units)
    let slice = performance.now()
    for (let index = 0; index < entities.length; index++) {
      const { entity, handle, visibility } = entities[index], entry = appearance.entries[handle]
      if (!entry) continue
      if (Number(visibility?.value ?? visibility) !== 0) { scene.userData.dwgUnrenderedNativeHandles.push(handle); continue }
      entity.setVisibility(0, false)
      try {
        const metadata = { handle, dwgNativeSourceHandle: handle, layerName: entry.layer, drawingLayerName: entry.layer, dwgBackgroundFill: entry.backgroundFill, dwgEntityType: entry.type, entityType: entry.type.replace(/^AcDb/, '').toUpperCase() }
        if (['AcDbText', 'AcDbMText', 'AcDbAttribute'].includes(entry.type)) metadata.odaDrawingRole = 'text'
        // Repeated block instances with the same basis and appearance differ
        // only by translation. Attribute-bearing inserts must be vectorized
        // independently because their text belongs to the individual insert.
        const blockKey = entry.block && !entry.hasAttributes && entry.blockTransform
          ? JSON.stringify([entry.block, entry.blockTransform.slice(0, 12), entry.layer, entry.colorIndex, entry.color, entry.linetype, entry.linetypeScale, entry.lineweight]) : null
        let textReuse
        if (entry.type === 'AcDbText' || entry.type === 'AcDbMText') {
          const multiline = entry.type === 'AcDbMText'
          const text = (multiline ? Module.OdDbMText : Module.OdDbText).cast(entity)
          try { textReuse = multiline ? nativeMTextReuseDescriptor(text) : nativeTextReuseDescriptor(text) } finally { close(text) }
        }
        const reuseKey = blockKey || (textReuse && JSON.stringify([entry.type, textReuse.basis, entry.layer, entry.colorIndex, entry.color, entry.linetype, entry.linetypeScale, entry.lineweight]))
        const origin = textReuse?.origin || entry.blockTransform?.slice(12, 15)
        const cached = reuseKey && blockCache.get(reuseKey)
        const linetype = entry.linetype?.toLowerCase() === 'bylayer' ? appearance.layers[entry.layer]?.linetype : entry.linetype
        const continuous = linetype?.toLowerCase() === 'continuous' && !entry.block
        const paths = continuous ? nativePaths(handle) : []
        const polyline = continuous ? entry.polyline : null
        const ribbon = polyline && (nativeRectangleStroke(polyline) || nativeWidePolylineGeometry(polyline))
        const plain = polyline?.width === 0 && !polyline.variableWidth && !polyline.bulges?.some(Boolean) ? polyline : null
        let objects
        if (cached) {
          const delta = origin.map((v, i) => (v - cached.origin[i]) / units)
          objects = cached.objects.map(source => {
            const object = source.clone()
            object.geometry = source.geometry.clone().translate(-delta[0], delta[2], delta[1])
            object.material = source.material.clone()
            object.userData = { ...source.userData, ...metadata }
            object.name = `${metadata.entityType} ${handle}`
            return object
          })
          if (blockKey) stats.reusedBlocks++
          else stats.reusedTexts++
        } else if (ribbon) {
          const u = polyline.units || units
          ribbon.translate(0, 0, polyline.points[0][2]).applyMatrix4(new Matrix4().set(-1/u,0,0,0,0,0,1/u,0,0,1/u,0,0,0,0,0,1))
          const object = new Mesh(ribbon, new MeshBasicMaterial({ color: 0xffffff, side: 2, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))
          object.userData = { ...metadata }; object.name = `${metadata.entityType} ${handle}`
          objects = [object]; stats.nativeEntities++
        } else if (plain || paths.length) {
          const positions = []
          if (plain) {
            const points = plain.closed ? [...plain.points, plain.points[0]] : plain.points, u = plain.units || units
            for (let i = 1; i < points.length; i++) for (const p of [points[i - 1], points[i]]) positions.push(-p[0]/u, p[2]/u, p[1]/u)
          }
          for (const path of plain ? [] : paths) for (let i = 1; i < path.points.length; i++) positions.push(...path.points[i - 1].toArray(), ...path.points[i].toArray())
          const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3))
          const object = new LineSegments(geometry, new LineBasicMaterial({ color: 0xffffff, toneMapped: false }))
          object.userData = { ...metadata }; object.name = `${metadata.entityType} ${handle}`
          objects = [object]; stats.nativeEntities++
        } else {
          const beforeExport = performance.now()
          appCore.exportSvg(output); stats.svgExports++
          const beforeGeometry = performance.now()
          stats.svgExportMs += beforeGeometry - beforeExport
          stats.svgTypes[entry.type] = (stats.svgTypes[entry.type] || 0) + 1
          objects = await drawingSvgGeometry(fs.readFile(output, { encoding: 'utf8' }), matrix, metadata, markerColor)
          stats.svgGeometryMs += performance.now() - beforeGeometry
        }
        if (entry.block && !cached) objects.push(...nativeBlockWidthMeshes(appearance, entry, records, metadata, units))
        if (reuseKey && !cached) blockCache.set(reuseKey, { origin, objects })
        for (const object of objects) {
          object.visible = !appearance.layers[entry.layer]?.off && !appearance.layers[entry.layer]?.frozen
          scene.add(object)
        }
        if (!objects.length) scene.userData.dwgUnrenderedNativeHandles.push(handle)
      } finally { entity.setVisibility(1, false) }
      if (performance.now() - slice >= 12) {
        onStatus(`Reading DWG entities ${index + 1}/${entities.length}`)
        await yieldDrawingTask(); slice = performance.now()
      }
    }
    if (!scene.children.length) throw new Error('DrawingWeb produced no visible Model Space geometry.')
    stats.vectorizationMs = performance.now() - started
    scene.userData.dwgLoadStats = stats
    onStatus('DWG geometry ready')
    return scene
  } catch (error) {
    scene.traverse(object => { object.geometry?.dispose(); object.material?.dispose() })
    throw error
  } finally {
    for (const { point, pointObject, visibility } of definitionPoints) { point.setVisibility(visibility, false); close(point); close(pointObject) }
    for (const { line, id } of markers) { line.erase(true); close(id); close(line) }
    for (const { entity, source, visibility } of entities) { entity.setVisibility(visibility, false); close(entity); close(source) }
    for (const { layer, source, name, off, frozen, plot } of layers) {
      layer.setIsOff(off); layer.setIsFrozen(frozen); layer.setIsPlottable(plot); close(layer); close(source)
    }
    if (fs.analyzePath(output).exists) fs.unlink(output)
    close(iterator); close(record); close(opened); close(recordId)
  }
}

