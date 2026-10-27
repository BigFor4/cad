import {parseNativeMText} from './DrawingMTextParser.mjs'
import {richTextValue,escapeDrawingUnicode} from './DrawingRichText.mjs'

const recordCache = new WeakMap()
export function hasInlineMTextColors (contents) {
  return /\\[Cc]\d+;?/i.test(String(contents))
}
export function hiddenMTextContents (lines) {
  return lines.map(line => ' '.repeat(Math.max(1, [...String(line)].length))).join('\\P')
}
export function blockTextEntries(appearance, rootHandle) {
  const entries = appearance?.entries, root = entries?.[String(rootHandle)]
  if (!root?.block) return []
  let records = recordCache.get(appearance)
  if (!records) {
    records = new Map()
    for (const [handle, entry] of Object.entries(entries)) {
      if (!records.has(entry.record)) records.set(entry.record, [])
      records.get(entry.record).push({handle, entry})
    }
    recordCache.set(appearance, records)
  }
  const result = []
  const definitions = (records.get(root.block) || [])
    .filter(({entry}) => entry.type === 'AcDbAttributeDefinition')
    .map(({entry}) => entry.attributeDefinition)
    .filter(Boolean)
  for (const attribute of root.attributes || []) {
    const defaultText = definitions.find(definition => definition.tag === attribute.tag)?.text
    const value = String(attribute.text || defaultText || '')
    result.push({
      handle: String(attribute.handle),
      instancePath: [String(rootHandle)],
      entityType: 'TEXT',
      isAttribute: true,
      canSplit: false,
      value,
      raw: value,
      payloadIndex: 0,
      reason: null,
      bounds: null,
      blockTransform: root.blockTransform,
      tag: attribute.tag || ''
    })
  }
  const visit = (block, path, stack) => {
    if (stack.has(block)) return
    const next = new Set(stack).add(block)
    for (const {handle, entry} of records.get(block) || []) {
      if (entry.block) { visit(entry.block, [...path, handle], next); continue }
      if (!['AcDbText', 'AcDbMText'].includes(entry.type)) continue
      const properties = entry.nativeTextProperties?.properties || []
      const raw = String(properties.find(p => p.label === 'Contents')?.value ?? entry.mtextContents ?? '')
      if (!raw) continue
      const parsed = entry.type === 'AcDbMText' ? parseNativeMText(raw) : null
      const value = parsed ? richTextValue(parsed.doc) : raw
      if (!value.trim()) continue
      // Preserve the native control prefix/suffix verbatim. A text payload split
      // by inline controls needs the richer child editing context instead.
      const payloadIndex = value ? raw.indexOf(value) : -1
      let reason = null
      if (path.length > 1) reason = 'Nested block text needs a separate instance context.'
      else if (parsed?.reason || (parsed && (payloadIndex < 0 || payloadIndex !== raw.lastIndexOf(value)))) reason = 'This text needs the full rich text editing context.'
      const canSplit = entry.type === 'AcDbMText' && path.length === 1 && value.split(/\r?\n/).length > 1
      result.push({handle, instancePath:path, entityType:parsed ? 'MTEXT' : 'TEXT', nativeType:entry.type, canSplit, reason, value, raw, payloadIndex, bounds:entry.textBounds, blockTransform:root.blockTransform})
    }
  }
  visit(root.block, [String(rootHandle)], new Set())
  return result
}
export function blockTextChange(entry, value) {
  if (entry.reason) throw new Error(entry.reason)
  value = String(value)
  if (!value.trim()) throw new Error('Text contents cannot be empty.')
  if (entry.entityType === 'TEXT') {
    if (/[\r\n]/.test(value)) throw new Error('Native TEXT must remain a single line.')
    return {handle:entry.handle, properties:{contents:value}}
  }
  const escaped = escapeDrawingUnicode(value.replace(/\\/g, '\\\\').replace(/[{}]/g, '\\$&').replace(/\r?\n/g, '\\P'))
  return {handle:entry.handle, properties:{richContents:entry.raw.slice(0, entry.payloadIndex) + escaped + entry.raw.slice(entry.payloadIndex + entry.value.length)}}
}
