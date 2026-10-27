import { TEXT_FONT_FAMILIES, getDrawingFontUrl, getDxfTextStyle } from './TextFontFamilies.mjs'

// Windows font filenames frequently differ from their family name (arialbd,
// ARIALN, etc.). Explicit references prevent the cloud worker's ASCII-only
// fallback from replacing Vietnamese glyphs with question marks.
const FONT_ALIASES = {
  'arial.ttf': ['Arial'], 'arialbd.ttf': ['Arial', 'bold'],
  'ariali.ttf': ['Arial', 'normal', 'italic'], 'arialbi.ttf': ['Arial', 'bold', 'italic'],
  'arialn.ttf': ['Arial'], 'arialnb.ttf': ['Arial', 'bold'],
  'arialni.ttf': ['Arial', 'normal', 'italic'], 'arialnbi.ttf': ['Arial', 'bold', 'italic'],
  'tahoma.ttf': ['Noto Sans'], 'tahomabd.ttf': ['Noto Sans', 'bold'],
  'segoeui.ttf': ['Noto Sans'], 'segoeuib.ttf': ['Noto Sans', 'bold'],
  'segoeuii.ttf': ['Noto Sans', 'normal', 'italic'], 'segoeuiz.ttf': ['Noto Sans', 'bold', 'italic'],
  'cambria.ttf': ['Times New Roman'], 'cambriab.ttf': ['Times New Roman', 'bold'],
  'cambriai.ttf': ['Times New Roman', 'normal', 'italic'], 'cambriaz.ttf': ['Times New Roman', 'bold', 'italic']
}

// A DWG names its fonts; it does not embed their TrueType outlines. Supply the
// same bundled files to Open Cloud before asking it to tessellate saved text.
export function drawingFontReferences (appearance) {
  const families = new Set(), namedFiles = new Set()
  for (const entry of Object.values(appearance?.entries || {})) {
    if (entry.fontFile) namedFiles.add(entry.fontFile.split(/[\\/]/).pop().toLowerCase())
    for (const match of (entry.mtextContents || '').matchAll(/\\f([^|;{}\\]+)(?:\|[^;]*)?;/gi)) {
      if (/\.ttf$/i.test(match[1])) namedFiles.add(match[1].toLowerCase())
      const family = TEXT_FONT_FAMILIES.find(name => name.toLowerCase() === match[1].toLowerCase())
      if (family) families.add(family)
    }
  }
  for (const family of TEXT_FONT_FAMILIES) {
    if (namedFiles.has(getDxfTextStyle(family).font.toLowerCase()) || ['normal','bold'].some(weight => ['normal','italic'].some(style => namedFiles.has(getDrawingFontUrl(family,weight,style).split('/').pop().toLowerCase())))) families.add(family)
  }
  const references = new Map()
  for (const name of namedFiles) {
    const alias = FONT_ALIASES[name]
    if (alias) references.set(name, getDrawingFontUrl(...alias))
  }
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
