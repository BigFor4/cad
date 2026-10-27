import { TEXT_FONT_FAMILIES, supportsDrawingFontStyle } from './TextFontFamilies.mjs'
export function normalizeRichText (doc, defaults = {}) {
  const normalizeRun = run => ({
    text: String(run.text || '').replace(/\r/g,''),
    fontFamily: TEXT_FONT_FAMILIES.includes(run.fontFamily) ? run.fontFamily : defaults.fontFamily || 'Arial',
    textSize: Number(run.textSize ?? defaults.textSize)>0 ? Number(run.textSize ?? defaults.textSize) : 2, widthFactor:Number(run.widthFactor ?? defaults.widthFactor)>0?Number(run.widthFactor ?? defaults.widthFactor):1,
    color: /^#[0-9a-f]{6}$/i.test(run.color || '') ? run.color : defaults.textColor || defaults.color || '#ffffff',
    bold: supportsDrawingFontStyle(run.fontFamily || defaults.fontFamily, 'bold') && (run.bold ?? defaults.fontWeight === 'bold'), italic: supportsDrawingFontStyle(run.fontFamily || defaults.fontFamily, 'italic') && (run.italic ?? defaults.fontStyle === 'italic'), underline: run.underline ?? Boolean(defaults.fontUnderline)
  })
  return { version:1, paragraphs:(doc?.paragraphs?.length ? doc.paragraphs : [{runs:[{text:String(doc?.text || '')}]}]).map(p=>({align:['left','center','right','justify'].includes(p.align) ? p.align : defaults.textAlign || 'left', lineSpacing:(Number(p.lineSpacing)>0?Number(p.lineSpacing):1.25),runs:(p.runs || []).map(normalizeRun)})) }
}
export function richTextValue (doc) { return doc.paragraphs.map(p=>p.runs.map(r=>r.text).join('')).join('\n') }
export function plainRichText (text, defaults = {}) { return normalizeRichText({paragraphs:String(text).split('\n').map(text=>({runs:[{text}]}))},defaults) }

// A single layout supplies both canvas rendering and PDF/DWG run positions.
export function layoutRichText (doc, width, measure, { breakLongWords = true } = {}) {
  const result=[]; let y=0
  for (const paragraph of doc.paragraphs) {
    let runs=[], used=0, maxHeight=0
    const flush = (last = false) => {
      if (!breakLongWords) while(runs.length && /\s$/.test(runs.at(-1).text)) {
        const lastRun=runs.at(-1),text=lastRun.text.trimEnd(),removed=measure(lastRun.text,lastRun)-measure(text,lastRun)
        used-=removed;lastRun.width-=removed;lastRun.text=text;if(!text)runs.pop()
      }
      const height=maxHeight || paragraph.runs[0]?.textSize || 2
      const free=breakLongWords?Math.max(0,width-used):width-used, align=paragraph.align
      const spaces=align==='justify' && !last ? runs.reduce((n,r)=>n+(r.text.match(/ /g)||[]).length,0) : 0
      let x=align==='center' ? free/2 : align==='right' ? free : 0
      for(const run of runs) {
        result.push({...run,x,baseline:y+height*.9,height:run.textSize})
        x+=run.width+(spaces ? (run.text.match(/ /g)||[]).length*free/spaces : 0)
      }
      y+=height*paragraph.lineSpacing; runs=[];used=0;maxHeight=0
    }
    const append = (text,run) => {
      const w=measure(text,run)
      if(!breakLongWords && /^\s+$/.test(text) && (!used || used+w>width))return
      if(used+w>width && used>0) flush()
      if(breakLongWords && w>width && text.length>1) {for(const char of Array.from(text)) append(char,run);return}
      // Retain a separate space when justifying, so PDF follows the canvas.
      const previous=runs.at(-1)
      if(previous && paragraph.align!=='justify' && JSON.stringify({...previous,text:undefined,width:undefined})===JSON.stringify({...run,text:undefined})) {previous.text+=text;previous.width+=w}
      else runs.push({...run,text,width:w})
      used+=w;maxHeight=Math.max(maxHeight,run.textSize)
    }
    for(const run of paragraph.runs) for(const token of run.text.split(/(\n|\s+)/).filter(Boolean)) {
      if(token.includes('\n')) {flush();continue}
      if(paragraph.align==='justify' && / /.test(token)) for(const char of token) append(char,run)
      else append(token,run)
    }
    flush(true)
  }
  return {runs:result,height:y}
}
export const drawingMTextColorToRgb = value => ((Number(value) & 255) << 16) | (Number(value) & 0xff00) | ((Number(value) >>> 16) & 255)
export const escapeDrawingUnicode = text => String(text).replace(/[\u0080-\uffff]/g, char => `\\U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')}`)
const escapeMText = text => escapeDrawingUnicode( String(text).replace(/\\/g,'\\\\').replace(/[{}]/g,'\\$&').replace(/\n/g,'\\P'))
export function richTextToMText (doc, baseHeight=2, heightScale = () => 1, fontName = run => run.fontFamily) {
  return doc.paragraphs.map(p=>`\\pxq${({left:'l',center:'c',right:'r',justify:'j'})[p.align] || 'l'};`+p.runs.map(r=>{
    const hex=r.color.slice(1), rgb=parseInt(hex,16), bgr=((rgb&255)<<16)|(rgb&0xff00)|((rgb>>16)&255)
    const font=fontName(r).replace(/[;{}\\|]/g,'')
    const fontCode = !font ? '' : /\.ttf$/i.test(font) ? `\\F${font};` : `\\f${font}|b${r.bold?1:0}|i${r.italic?1:0}|c0|p34;`
    return `{${fontCode}\\W${r.widthFactor || 1};\\H${Number((r.textSize*heightScale(r)/baseHeight).toFixed(6))}x;\\c${bgr};${r.underline?'\\L':''}${escapeMText(r.text)}${r.underline?'\\l':''}}`
  }).join('')).join('\\P')
}

// Keep the common prefix/suffix (including their runs) when Properties changes
// plain contents. Iterate code points so Unicode surrogate pairs stay intact.
export function replaceRichTextValue(doc,value) {
 const old=Array.from(richTextValue(doc)),next=Array.from(String(value));let prefix=0,suffix=0;
 while(prefix<old.length && prefix<next.length && old[prefix]===next[prefix])prefix++;
 while(suffix<old.length-prefix && suffix<next.length-prefix && old[old.length-1-suffix]===next[next.length-1-suffix])suffix++;
 const chars=[],paragraphs=doc.paragraphs;
 paragraphs.forEach((p,index)=>{if(index)chars.push({char:'\n',paragraph:p,run:p.runs[0] || {}});for(const run of p.runs)for(const char of Array.from(run.text))chars.push({char,paragraph:p,run});});
 const seed=chars[Math.max(0,prefix-1)] || {paragraph:paragraphs[0] || {},run:paragraphs[0]?.runs[0] || {}};
 const combined=[...chars.slice(0,prefix),...next.slice(prefix,next.length-suffix).map(char=>({...seed,char})),...(suffix?chars.slice(-suffix):[])];
 const result=[{...paragraphs[0],runs:[]}];
 for(const item of combined){if(item.char==='\n'){result.push({...item.paragraph,runs:[]});continue;}const runs=result.at(-1).runs,last=runs.at(-1),style={...item.run,text:''};if(last && JSON.stringify({...last,text:''})===JSON.stringify(style))last.text+=item.char;else runs.push({...style,text:item.char});}
 if(!combined.length)result[0].runs=[{...seed.run,text:''}];
 return {version:1,paragraphs:result};
}
