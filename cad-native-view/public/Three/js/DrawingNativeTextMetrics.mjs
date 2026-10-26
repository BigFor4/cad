import { loadDrawingOutlineFont } from './DrawingPdfText.mjs'
import { getDrawingFontUrl } from './TextFontFamilies.mjs'

const metrics = new WeakMap()
const style = run => ({fontFamily: run.fontFamily, fontWeight: run.bold || run.fontWeight === 'bold' ? 'bold' : 'normal', fontStyle: run.italic || run.fontStyle === 'italic' ? 'italic' : 'normal'})
const key = run => { const s=style(run);return getDrawingFontUrl(s.fontFamily,s.fontWeight,s.fontStyle) }

export function drawingCadFontHeight (font) {
  // DrawingWeb normalizes TrueType text height to the capital A's ascent.
  // Canvas and OpenType outlines use an em. Preserve the authored em size.
  return font.charToGlyph('A').getBoundingBox().y2 / font.unitsPerEm || 1
}

export async function prepareDrawingNativeTextMetrics (scene, loadFont = loadDrawingOutlineFont) {
  const objects=[];scene.traverse(object=>{if(object.userData?.richText || object.userData?.isMeasureLabel)objects.push(object)})
  for (const object of objects) {
    const data=object.userData,runs=data.richText?.paragraphs.flatMap(p=>p.runs) || [{fontFamily:data.fontFamily,fontWeight:data.fontWeight,fontStyle:data.fontStyle,textSize:data.textSize}], fonts=new Map()
    for (const run of runs) if (!fonts.has(key(run))) fonts.set(key(run),await loadFont(style(run)))
    const scale=run=>drawingCadFontHeight(fonts.get(key(run)))
    const lines=object.userData.dxfTextLines || [],first=lines[0]
    let top=-Infinity,left=Infinity
    if(first?.point)for(const line of lines) {
      if(!line.point || Math.abs(line.point.z-first.point.z)>1e-8)continue
      const font=fonts.get(key(line));if(!font)continue
      const b=font.getPath(line.text,0,0,line.height).getBoundingBox()
      top=Math.max(top,line.point.z-b.y1)
      left=Math.min(left,-line.point.x+b.x1)
    }
    metrics.set(object,{fontFor:run=>fonts.get(key(run)),scale,baseScale:runs.length ? scale(runs[0]) : 1,top,left})
  }
}
export const getDrawingNativeTextMetrics = object => metrics.get(object)

export function inheritDrawingNativeTextMetrics (source, target, run) {
  const parent=metrics.get(source)
  if(!parent)return
  const bounds=parent.fontFor(run).getPath(run.text,0,0,run.height).getBoundingBox()
  metrics.set(target,{scale:parent.scale,baseScale:parent.scale(run),top:run.point.z-bounds.y1,left:-run.point.x+bounds.x1})
}
