import { createDrawingPdfTextMeshes } from './DrawingPdfText.mjs'
import { Vector3 } from '../build/three.module.js'
import { getDrawingLayerName } from './DrawingLayerMetadata.mjs'
import { getDrawingLineIndices } from './DrawingLineGeometry.mjs'

const encoder = new TextEncoder()
const number = value => Number(value.toFixed(5)).toString()
const utf16 = value => '<FEFF' + Array.from(String(value), character => {
  let result = ''
  for (let i = 0; i < character.length; i++) result += character.charCodeAt(i).toString(16).padStart(4, '0')
  return result
}).join('') + '>'
const joinBytes = parts => {
  const bytes = parts.map(part => typeof part === 'string' ? encoder.encode(part) : part)
  const result = new Uint8Array(bytes.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of bytes) { result.set(part, offset); offset += part.length }
  return result
}

// Read source records, not the optimized render batches or selection helpers.
// Source.visible is intentionally false for batched objects; the record owns it.
export function collectDrawingPdfObjects (scene) {
  const objects = []
  const visit = (object, inheritedLayer) => {
    if (object.userData?.odaMergedRender || object.isCamera || object.isLight) return
    if (object.odaMergedRecord ? !object.odaMergedRecord.visible : object.visible === false) return
    const layer = getDrawingLayerName(object, inheritedLayer) || '0'
    if (typeof object.userData?.text === 'string' && (object.userData?.editData?.type === 'textBox' || object.isSprite || object.userData?.dxfTextLines?.length)) { objects.push({ object, layer, text: true }); return }
    if (object.geometry && !object.userData?.textBoxFrame && !object.userData?.markupTextOutline) objects.push({ object, layer })
    if (object.isSprite) throw new Error('This drawing contains image/sprite objects. Vector PDF export currently supports CAD meshes, lines and points.')
    for (const child of object.children || []) visit(child, layer)
  }
  scene.updateMatrixWorld(true)
  for (const child of scene.children) visit(child, '')
  return objects
}

export function getDrawingPdfLayers (scene) {
  const layers = new Map()
  for (const { layer } of collectDrawingPdfObjects(scene)) layers.set(layer, (layers.get(layer) || 0) + 1)
  return [...layers].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => ({ name, count }))
}

function rgbOfHex (value) {
  if (!/^#[\da-f]{6}$/i.test(value || '')) throw new Error('Choose a valid six-digit PDF background color.')
  return [0, 2, 4].map(offset => parseInt(value.slice(offset + 1, offset + 3), 16))
}

function isLightColor ([red, green, blue]) {
  const linear = [red, green, blue].map(value => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722 >= 0.5
}

function colorOf (object, lightBackground, background, backgroundColor) {
  const raw = object.odaMergedOriginalMaterial || object.material
  const material = Array.isArray(raw) ? raw[0] : raw
  let color = material?.color?.getHex?.() ?? object.userData?.dwgOriginalColor ?? 0xffffff
  // Adaptive white and drawing-background masks become ink/paper together.
  if (lightBackground && color === 0xffffff && object.userData?.odaDrawingRole !== 'background') color = 0
  if (background === 'paper' && object.userData?.odaDrawingRole === 'background' && color === 0x212830) color = 0xffffff
  if (background === 'custom' && object.userData?.odaDrawingRole === 'background') color = (backgroundColor[0] << 16) | (backgroundColor[1] << 8) | backgroundColor[2]
  return [(color >> 16) & 255, (color >> 8) & 255, color & 255].map(value => number(value / 255)).join(' ')
}

export async function createDrawingVectorPdf (scene, { layers, pageSize = 'A3', background = 'paper', backgroundColor = '#ffffff', lineweights = false } = {}) {
  const backgroundRgb = background === 'custom' ? rgbOfHex(backgroundColor) : background === 'drawing' ? [33, 40, 48] : [255, 255, 255]
  const lightBackground = background === 'paper' || background === 'custom' && isLightColor(backgroundRgb)
  const selected = layers ? new Set(layers) : null
  const entries = []
  for (const entry of collectDrawingPdfObjects(scene).filter(entry => !selected || selected.has(entry.layer))) {
    if (entry.text) for (const object of await createDrawingPdfTextMeshes(entry.object)) entries.push({ ...entry, object })
    else entries.push(entry)
  }
  if (!entries.length) throw new Error('Select at least one visible layer with drawing geometry.')
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const point = new Vector3()
  const worldPoint = (object, vertex) => {
    point.fromBufferAttribute(object.geometry.attributes.position, vertex).applyMatrix4(object.matrixWorld)
    // The CAD loader maps DWG +X to world -X and DWG +Y to world +Z.
    return [-point.x, point.z]
  }
  for (const { object } of entries) {
    const g = object.geometry, p = g.attributes.position
    if (!p) continue
    const index = g.index, end = Math.min(index?.count ?? p.count, g.drawRange.start + g.drawRange.count)
    for (let cursor = g.drawRange.start; cursor < end; cursor++) {
      const [x, y] = worldPoint(object, index ? index.getX(cursor) : cursor)
      if (!Number.isFinite(x + y)) continue
      bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x)
      bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y)
    }
  }
  if (!Number.isFinite(bounds.minX)) throw new Error('The selected layers contain no exportable geometry.')
  const width = Math.max(bounds.maxX - bounds.minX, 1e-6), height = Math.max(bounds.maxY - bounds.minY, 1e-6)
  const sizes = { A4: [595.276, 841.89], A3: [841.89, 1190.551] }
  let [pageWidth, pageHeight] = sizes[pageSize] || sizes.A3
  if (width > height) [pageWidth, pageHeight] = [pageHeight, pageWidth]
  const margin = 28.3465, scale = Math.min((pageWidth - 2 * margin) / width, (pageHeight - 2 * margin) / height)
  const offsetX = (pageWidth - width * scale) / 2, offsetY = (pageHeight - height * scale) / 2
  const xy = (object, vertex) => {
    const [x, y] = worldPoint(object, vertex)
    return `${number((x - bounds.minX) * scale + offsetX)} ${number((y - bounds.minY) * scale + offsetY)}`
  }
  const names = [...new Set(entries.map(entry => entry.layer))].sort()
  const layerIndices = new Map(names.map((name, i) => [name, i]))
  const backgroundFill = backgroundRgb.map(value => number(value / 255)).join(' ')
  const commands = ['1 J 1 j', `${backgroundFill} rg`, `0 0 ${number(pageWidth)} ${number(pageHeight)} re f`]
  // Preserve display order, but paint masks before glyphs, even across layers.
  entries.sort((a, b) => (a.object.userData?.odaDrawingRole === 'background' ? -1 : 0) - (b.object.userData?.odaDrawingRole === 'background' ? -1 : 0) || a.object.renderOrder - b.object.renderOrder)
  let primitiveCount = 0
  for (let entryIndex = 0; entryIndex < entries.length; entryIndex++) {
    const { object, layer } = entries[entryIndex], g = object.geometry, position = g.attributes.position
    if (!position) continue
    const color = colorOf(object, lightBackground, background, backgroundRgb)
    commands.push(`/OC /L${layerIndices.get(layer)} BDC`, `${color} rg ${color} RG`)
    if (object.isMesh) {
      const index = g.index, end = Math.min(index?.count ?? position.count, g.drawRange.start + g.drawRange.count)
      for (let cursor = g.drawRange.start; cursor + 2 < end; cursor += 3) {
        const vertices = [0, 1, 2].map(i => index ? index.getX(cursor + i) : cursor + i)
        commands.push(`${xy(object, vertices[0])} m ${xy(object, vertices[1])} l ${xy(object, vertices[2])} l h`)
        primitiveCount++
      }
      commands.push('f')
    } else if (object.isLine) {
      const weight = object.userData?.dwgLineweight
      commands.push(`${number(lineweights ? (weight > 0 ? weight / 100 * 72 / 25.4 : 0.25 * 72 / 25.4) : 0)} w`)
      const indices = getDrawingLineIndices(object)
      for (let i = 0; i < indices.length; i += 2) { commands.push(`${xy(object, indices[i])} m ${xy(object, indices[i + 1])} l`); primitiveCount++ }
      commands.push('S')
    } else if (object.isPoints) {
      const index = g.index, end = Math.min(index?.count ?? position.count, g.drawRange.start + g.drawRange.count)
      commands.push(lineweights ? '0.5 w' : '0 w')
      for (let cursor = g.drawRange.start; cursor < end; cursor++) {
        const vertex = index ? index.getX(cursor) : cursor
        commands.push(`${xy(object, vertex)} m ${xy(object, vertex)} l`); primitiveCount++
      }
      commands.push('S')
    }
    commands.push('EMC')
    if (entryIndex % 50 === 49) await new Promise(resolve => setTimeout(resolve, 0))
  }
  if (!primitiveCount) throw new Error('The selected layers contain no exportable primitives.')
  let content = encoder.encode(commands.join('\n')), filter = ''
  if (typeof CompressionStream !== 'undefined') {
    content = new Uint8Array(await new Response(new Blob([content]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
    filter = '/Filter /FlateDecode '
  }
  const layerIds = names.map((_, i) => i + 5)
  const refs = layerIds.map(id => `${id} 0 R`).join(' ')
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [${refs}] /D << /Name (Drawing layers) /Order [${refs}] /ON [${refs}] >> >> >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(pageWidth)} ${number(pageHeight)}] /Resources << /Properties << ${layerIds.map((id, i) => `/L${i} ${id} 0 R`).join(' ')} >> >> /Contents 4 0 R >>`,
    joinBytes([`<< ${filter}/Length ${content.length} >>\nstream\n`, content, '\nendstream']),
    ...names.map(name => `<< /Type /OCG /Name ${utf16(name)} >>`)
  ]
  const parts = ['%PDF-1.5\n%Vector CAD layers\n'], offsets = [0]
  let length = encoder.encode(parts[0]).length
  objects.forEach((object, i) => {
    offsets.push(length)
    const bytes = joinBytes([`${i + 1} 0 obj\n`, object, '\nendobj\n'])
    parts.push(bytes); length += bytes.length
  })
  parts.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`)
  for (const entry of entries) if (entry.text) { entry.object.geometry.dispose(); entry.object.material.dispose() }
  return { bytes: joinBytes(parts), layerCount: names.length, primitiveCount }
}
