import { TEXT_FONT_FAMILIES, getDrawingFontUrl, getDxfTextStyle } from './TextFontFamilies.mjs'

// A DWG names its fonts; it does not embed their TrueType outlines. Supply the
// same bundled files to Open Cloud before asking it to tessellate saved text.
export function drawingFontReferences (appearance) {
  const families = new Set(), namedFiles = new Set()
  for (const entry of Object.values(appearance?.entries || {})) {
    if (entry.fontFile) namedFiles.add(entry.fontFile.split(/[\\/]/).pop().toLowerCase())
    for (const match of (entry.mtextContents || '').matchAll(/\\f([^|;{}\\]+)(?:\|[^;]*)?;/gi)) {
      if (/\.ttf$/i.test(match[1])) namedFiles.add(match[1].toLowerCase())
      if (TEXT_FONT_FAMILIES.includes(match[1])) families.add(match[1])
    }
  }
  for (const family of TEXT_FONT_FAMILIES) {
    if (namedFiles.has(getDxfTextStyle(family).font.toLowerCase()) || ['normal','bold'].some(weight => ['normal','italic'].some(style => namedFiles.has(getDrawingFontUrl(family,weight,style).split('/').pop().toLowerCase())))) families.add(family)
  }
  const references = new Map()
  for (const family of families) {
    for (const weight of ['normal', 'bold']) for (const style of ['normal', 'italic']) {
      const url = getDrawingFontUrl(family, weight, style)
      references.set(url.split('/').pop(), url)
    }
    references.set(getDxfTextStyle(family).font, getDrawingFontUrl(family))
  }
  return [...references].map(([name, url]) => ({ name, url }))
}

export async function attachDrawingFonts (file, references, client, loadFont, digest) {
  if (!references.length) return
  const existing = await file.getReferences()
  const byName = new Map(existing.references.map(reference => [reference.name.toLowerCase(), reference]))
  const resources = new Map()
  for (const reference of references) {
    if (byName.has(reference.name.toLowerCase())) continue
    let resource = resources.get(reference.url)
    if (!resource) {
      const bytes = await loadFont(reference.url)
      const name = `ODA-font-${await digest(bytes)}.ttf`
      const found = await client.getFiles(0, 100, name, ['ttf'])
      resource = found.result.find(item => item.name === name && !item.isFileDeleted)
      if (!resource) resource = await client.uploadFile(new File([bytes], name, {type: 'font/ttf'}), {geometry: false, properties: false})
      resources.set(reference.url, resource)
    }
    byName.set(reference.name.toLowerCase(), {id: resource.id, name: reference.name})
  }
  await file.setReferences({...existing, references: [...byName.values()]})
}
