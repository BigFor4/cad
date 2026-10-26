import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, ShapeGeometry, ShapePath, Matrix4, Quaternion, Vector3 } from '../build/three.module.js'
import { getDrawingFontUrl } from './TextFontFamilies.mjs'

const fonts = new Map()
export async function loadDrawingOutlineFont (data) {
  const url = getDrawingFontUrl(data.fontFamily, data.fontWeight, data.fontStyle)
  if (!fonts.has(url)) {
    fonts.set(url, (async () => {
      const [{ default: opentype }, response] = await Promise.all([import('../examples/jsm/libs/opentype.module.js'), fetch(url)])
      if (!response.ok) throw new Error(`Unable to load PDF font: ${url}`)
      return opentype.parse(await response.arrayBuffer())
    })().catch(error => { fonts.delete(url); throw error }))
  }
  return fonts.get(url)
}

// Export-only vector outlines. Rendering keeps its existing texture and native
// DWG export keeps editable text; neither scene nor render geometry is changed.
export async function createDrawingPdfTextMeshes (object) {
  const data = object.userData, colors = new Map()
  // Native edits already have exact vector contours, including cap-height
  // normalization, wrapping, justification and masks. Rebuilding from the
  // em-based run metadata changes their size and baseline in the PDF.
  if (data.nativeTextSourceHandle) {
    const vectors = []
    object.updateWorldMatrix(true, true)
    const visit = child => {
      if (child.visible === false || child.userData?.textBoxFrame) return
      if (child.geometry && !child.material?.map && (child.userData?.textFrameGlyph || ['text', 'background'].includes(child.userData?.odaDrawingRole))) {
        const mesh = child.clone(false)
        mesh.geometry = child.geometry.clone()
        mesh.material = child.material.clone()
        mesh.matrixAutoUpdate = false
        mesh.matrixWorld.copy(child.matrixWorld)
        vectors.push(mesh)
      }
      for (const nested of child.children) visit(nested)
    }
    for (const child of object.children) visit(child)
    if (vectors.length) return vectors
  }
  const height = Number(data.isMeasureLabel ? data.textSize : data.dxfTextHeight || data.textSize) || 2
  const lines = data.dxfTextLines?.length ? data.dxfTextLines : String(data.text).split('\n').map((text, index) => ({ text, height, point: { x: 0, y: 0, z: -index * height * 1.25 }, align: data.textAlign || 'center' }))
  for (const line of lines) {
    const runStyle = { ...data, ...line }
    const font = await loadDrawingOutlineFont(runStyle)
    const color = line.textColor || data.textColor || data.labelColor || '#ffffff'
    if (!colors.has(color)) colors.set(color, [])
    const vertices = colors.get(color)
    const size = line.height || height
    const advance = font.getAdvanceWidth(line.text, size)
    const width = line.width || advance
    const xScale = advance > 0 ? width / advance : 1
    const align = line.align || 'left', offset = align === 'center' ? -width / 2 : align === 'right' ? -width : 0
    const anchor = line.point || { x: 0, y: 0, z: 0 }
    const glyphBounds = data.isMeasureLabel ? font.getPath(line.text,0,0,size).getBoundingBox() : null
    const centerZ = glyphBounds ? -(glyphBounds.y1+glyphBounds.y2)/2 : 0
    const shape = new ShapePath()
    for (const command of font.getPath(line.text, 0, 0, size).commands) {
      const x = command.x * xScale + offset, y = -command.y
      if (command.type === 'M') shape.moveTo(x, y)
      if (command.type === 'L') shape.lineTo(x, y)
      if (command.type === 'Q') shape.quadraticCurveTo(command.x1 * xScale + offset, -command.y1, x, y)
      if (command.type === 'C') shape.bezierCurveTo(command.x1 * xScale + offset, -command.y1, command.x2 * xScale + offset, -command.y2, x, y)
      if (command.type === 'Z') shape.currentPath.closePath()
    }
    const geometry = new ShapeGeometry(shape.toShapes(), 8)
    const position = geometry.attributes.position, indices = geometry.index
    for (let i = 0; i < (indices?.count ?? position.count); i++) {
      const j = indices ? indices.getX(i) : i
      vertices.push(anchor.x - position.getX(j), anchor.y || 0, anchor.z + position.getY(j) - centerZ)
    }
    geometry.dispose()
    if (runStyle.fontUnderline && width > 0) {
      const x0 = anchor.x - offset, x1 = x0 - width, z0 = anchor.z - size * 0.12, z1 = z0 - size * 0.05
      vertices.push(x0, anchor.y || 0, z0, x1, anchor.y || 0, z0, x0, anchor.y || 0, z1, x1, anchor.y || 0, z0, x1, anchor.y || 0, z1, x0, anchor.y || 0, z1)
    }
  }
  return [...colors].map(([color, vertices]) => {
  const mesh = new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3)), new MeshBasicMaterial({ color }))
  mesh.userData.odaDrawingRole = 'text'
  mesh.matrixAutoUpdate = false
  mesh.matrixWorld.copy(object.matrixWorld)
  if (object.isSprite) {
    // Sprite.scale is a camera-dependent display size, not a text transform.
    const position = object.getWorldPosition(new Vector3())
    let angle = Number(object.material?.rotation) || 0
    const segment = data.measureSegment
    if (segment?.start && segment?.finish) angle = Math.atan2(segment.finish.z - segment.start.z, segment.start.x - segment.finish.x)
    if(angle>Math.PI/2)angle-=Math.PI
    if(angle< -Math.PI/2)angle+=Math.PI
    mesh.matrixWorld.copy(new Matrix4().compose(position, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle), new Vector3(1, 1, 1)))
  }
  return mesh
  })
}
