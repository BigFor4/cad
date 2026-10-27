// Dispose shared import resources once, including materials retained by hidden
// editable batch sources. Removing the canvas alone leaves GPU buffers alive.
export function disposeDrawingResources (...roots) {
  const geometries = new Set(), materials = new Set(), textures = new Set()
  const addMaterial = value => {
    for (const material of Array.isArray(value) ? value : [value]) {
      if (!material || materials.has(material)) continue
      materials.add(material)
      for (const property of Object.values(material)) if (property?.isTexture) textures.add(property)
    }
  }
  for (const root of roots) root?.traverse(object => {
    if (object.geometry) geometries.add(object.geometry)
    addMaterial(object.material)
    addMaterial(object.odaMergedOriginalMaterial)
  })
  for (const texture of textures) texture.dispose()
  for (const material of materials) material.dispose()
  for (const geometry of geometries) geometry.dispose()
}
