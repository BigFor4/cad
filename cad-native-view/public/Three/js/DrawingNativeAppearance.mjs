import { MeshBasicMaterial } from '../build/three.module.js'
import { yieldDrawingTask } from './DrawingYield.mjs'
import { applyDrawingRenderOrder } from './DrawingRenderOrder.mjs'

export const CAD_BACKGROUND = 0x212830

export function attachNativeDrawingTypes (scene, appearance) {
  if (!appearance?.entries) return
  const names = { AcDbText: 'TEXT', AcDbMText: 'MTEXT', AcDbAttribute: 'TEXT', AcDbAttributeDefinition: 'TEXT' }
  scene.traverse(object => {
    const entry = appearance.entries[String(object.userData?.handle)]
    if (entry) object.userData.dwgEntityType = entry.type
    if (names[entry?.type]) object.userData.entityType = names[entry.type]
  })
}

function * applyNativeDrawingAppearanceSteps (scene, appearance) {
  let visited = 0
  if (!appearance?.entries) return
  scene.userData.odaDrawingBackground = appearance.background ?? CAD_BACKGROUND
  const nativeVectors = scene.userData.dwgLocalImport || scene.userData.dwgPreparedImport
  const records = new Map(), palettes = new Map()
  for (const entry of Object.values(appearance.entries)) {
    if (!records.has(entry.record)) records.set(entry.record, [])
    records.get(entry.record).push(entry)
  }
  const resolve = (entry, inherited) => {
    const layerName = entry.layer === '0' && inherited.layer ? inherited.layer : entry.layer
    const layer = appearance.layers[layerName]
    const index = entry.colorIndex === 256 ? layer?.colorIndex : entry.colorIndex
    let color = entry.colorIndex === 256 ? layer?.color : entry.color
    if (index === 0) color = inherited.color ?? 0xffffff
    if (index === 7) color = 0xffffff
    return { layer: layerName, color, adaptive: index === 7 || (index === 0 && inherited.adaptive) }
  }
  const blockPalette = (entry, context) => {
    const key = `${entry.block}:${context.layer}:${context.color}`
    if (palettes.has(key)) return palettes.get(key)
    const colors = [], seen = new Set()
    const append = color => {
      const key = `${color.color}:${Boolean(color.adaptive)}`
      if (!seen.has(key)) { seen.add(key); colors.push(color) }
    }
    palettes.set(key, colors)
    for (const member of records.get(entry.block) || []) {
      const resolved = resolve(member, context)
      if (member.block) blockPalette(member, resolved).forEach(append)
      else if (Number.isFinite(resolved.color)) { append(resolved); (member.inlinePalette || []).forEach(append) }
    }
    return colors
  }
  const colorKey = color => color.map(c => c.toFixed(6)).join(',')
  const knownColors = new Map()
  const collectColors = (object, inherited = {}) => {
    const entry = appearance.entries[String(object.userData?.handle)]
    const context = entry ? { ...resolve(entry, inherited), entry } : inherited
    if (object.geometry && context.entry && context.entry.type !== 'AcDbWipeout' && !context.entry.block && !context.entry.inlineColors && object.userData.odaDrawingRole !== 'background') {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material?.color || material.vertexColors || !Number.isFinite(context.color)) continue
        const key = colorKey(material.color.toArray())
        if (!knownColors.has(key)) knownColors.set(key, new Set())
        knownColors.get(key).add(context.color)
      }
    }
    for (const child of object.children) collectColors(child, context)
  }
  collectColors(scene)
  const paletteMatches = new WeakMap()
  const primitiveColor = (source, palette, fallback, direct = false) => {
    if (!palette?.length) return fallback
    let cache = paletteMatches.get(palette)
    if (!cache) { cache = new Map(); paletteMatches.set(palette, cache) }
    const key = `${colorKey(source)}:${fallback}`
    if (cache.has(key)) return cache.get(key)
    // One GLTF handle may collapse all entities inside an INSERT. Match its
    // individual primitive to that block's native palette, not the INSERT's
    // base color, which would turn a multicolor symbol into one solid color.
    const calibrated = direct ? null : knownColors.get(colorKey(source))
    const matches = palette.filter(candidate => calibrated?.has(candidate.color))
    if (matches.length && new Set(matches.map(candidate => candidate.color)).size === 1) { cache.set(key, matches[0].color); return matches[0].color }
    let best = fallback, distance = Infinity
    for (const candidate of palette) {
      const channels = [(candidate.color >> 16) & 255, (candidate.color >> 8) & 255, candidate.color & 255]
      const expected = candidate.adaptive ? [0, 0, 0] : channels.map(c => c / 255)
      const delta = expected.reduce((sum, c, i) => sum + (c - source[i]) ** 2, 0)
      if (delta < distance) { distance = delta; best = candidate.color }
    }
    cache.set(key, best)
    return best
  }
  function * visit (object, inherited = {}) {
    if (++visited % 64 === 0) yield
    const entry = appearance.entries[String(object.userData?.handle)]
    let context = inherited
    if (entry) {
      context = { ...resolve(entry, inherited), entry, directPalette: inherited.directPalette || entry.richTextBlock, source: entry.modelSpace ? String(object.userData.handle) : inherited.source }
      if (entry.block) context.palette = blockPalette(entry, context)
      else if (entry.inlinePalette?.length) context.palette = [context, ...entry.inlinePalette]
    }
    if (object.geometry?.getAttribute('position') && object.material) {
      if (nativeVectors) object.userData.dwgNativeVector = true
      if (context.source) object.userData.dwgNativeSourceHandle = context.source
      if (context.layer) object.userData.drawingLayerName = context.layer
      const wipeout = context.entry?.type === 'AcDbWipeout'
      if (wipeout) object.userData.odaDrawingRole = 'background'
      const background = wipeout || object.userData.odaDrawingRole === 'background' && context.entry?.backgroundFill
      const color = background
        ? wipeout || context.entry.useBackgroundColor ? scene.userData.odaDrawingBackground : context.entry.backgroundColor
        : context.color
      if (Number.isFinite(color) && (!context.entry?.inlineColors || context.palette?.length || background)) {
        const wasArray = Array.isArray(object.material)
        const materials = (wasArray ? object.material : [object.material]).map(source => {
          // CAD colors are unlit sRGB values. Lighting a MeshStandardMaterial
          // changes the palette and makes export/read cycles drift in color.
          const material = object.isMesh ? new MeshBasicMaterial() : source.clone()
          if (object.isMesh) {
            for (const key of ['side', 'transparent', 'opacity', 'alphaTest', 'depthTest', 'depthWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'map', 'alphaMap']) material[key] = source[key]
          }
          const nativeColor = background ? color : primitiveColor(source.color.toArray(), context.palette, color, context.entry?.inlineColors || context.directPalette)
          material.color.setHex(nativeColor)
          object.userData.dwgOriginalColor = nativeColor
          material.vertexColors = false
          material.toneMapped = false
          return material
        })
        object.material = wasArray ? materials : materials[0]
      }
      object.userData.dwgLineweight = context.entry?.lineweight === -1
        ? appearance.layers[context.layer]?.lineweight : context.entry?.lineweight
    }
    for (const child of object.children) yield * visit(child, context)
  }
  yield * visit(scene)
  applyDrawingRenderOrder(scene, appearance)
}

export function applyNativeDrawingAppearance (scene, appearance) {
  const steps = applyNativeDrawingAppearanceSteps(scene, appearance)
  while (!steps.next().done) {}
}

export async function applyNativeDrawingAppearanceProgressive (scene, appearance) {
  const steps = applyNativeDrawingAppearanceSteps(scene, appearance)
  let result, slice = performance.now()
  do {
    result = steps.next()
    if (!result.done && performance.now() - slice >= 8) {
      await yieldDrawingTask(); slice = performance.now()
    }
  } while (!result.done)
}
