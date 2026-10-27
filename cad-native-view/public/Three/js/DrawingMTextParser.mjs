import {resolveDrawingFontStyle} from './TextFontFamilies.mjs'
import {normalizeRichText,drawingMTextColorToRgb} from './DrawingRichText.mjs'

// Parse the formatting supported by the editor. Unsupported native controls
// produce a capability reason instead of silently dropping their formatting.
export function parseNativeMText(contents,defaults={}) {
 contents=String(contents).replace(/%%([dpc])/gi,(_,code)=>({d:'°',p:'±',c:'⌀'})[code.toLowerCase()])
 const base=resolveDrawingFontStyle(defaults.fontFamily)
 let state={fontFamily:base?.fontFamily||defaults.fontFamily||'Arial',textSize:defaults.textSize||2,color:defaults.textColor||'#ffffff',bold:defaults.fontWeight==='bold'||base?.fontWeight==='bold',italic:defaults.fontStyle==='italic'||base?.fontStyle==='italic',underline:false,widthFactor:Number(defaults.widthFactor)||1},stack=[],paragraphs=[{align:defaults.textAlign||'left',runs:[]}],unsupported=null
 const append=text=>{const runs=paragraphs.at(-1).runs,last=runs.at(-1);if(last&&Object.keys(state).every(k=>last[k]===state[k]))last.text+=text;else runs.push({...state,text})}
 const paragraph=()=>paragraphs.push({align:paragraphs.at(-1).align,runs:[]})
 for(let i=0;i<contents.length;) {
  const c=contents[i++]
  if(c==='{'){stack.push({...state});continue}
  if(c==='}'){state=stack.pop()||state;continue}
  if(c!=='\\'){append(c);continue}
  const code=contents[i++]
  if(['\\','{','}'].includes(code)){append(code);continue}
  if(code==='P'){paragraph();continue}
  if(code==='~'){append('\u00a0');continue}
  if(code==='L'||code==='l'){state.underline=code==='L';continue}
  if(code==='U'&&contents[i]==='+') {const hex=contents.slice(i+1,i+5);if(/^[a-f\d]{4}$/i.test(hex)){append(String.fromCharCode(parseInt(hex,16)));i+=5;continue}}
  const end=contents.indexOf(';',i)
  if(end<0){unsupported=`Unsupported MTEXT control: ${code}`;break}
  const value=contents.slice(i,end);i=end+1
  if(code==='f'||code==='F') {const [font,...options]=value.split('|');const resolved=resolveDrawingFontStyle(font);state.fontFamily=resolved?.fontFamily||font.replace(/\.(ttf|shx)$/i,'');if(resolved){state.bold=resolved.fontWeight==='bold';state.italic=resolved.fontStyle==='italic'}for(const option of options){if(/^b[01]$/.test(option))state.bold=option==='b1';if(/^i[01]$/.test(option))state.italic=option==='i1'}}
  else if(code==='H'){const h=parseFloat(value);if(!(h>0)){unsupported='Invalid MTEXT height';break}state.textSize=value.endsWith('x')?(defaults.textSize||2)*h:h/(defaults.units||1)}
  else if(code==='W'){const width=Number(value);if(width>0)state.widthFactor=width;else unsupported='Invalid MTEXT width factor'}
  else if(code==='c')state.color='#'+drawingMTextColorToRgb(Number(value)).toString(16).padStart(6,'0')
  else if(code==='C'){const colors=['#000000','#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#ffffff'];if(Number(value)<8)state.color=colors[Number(value)];else if(![0,256].includes(Number(value)))unsupported='This indexed MTEXT color is not editable.'}
  else if(code==='p'){const alignment=value.match(/q([lcr])/);if(alignment)paragraphs.at(-1).align={l:'left',c:'center',r:'right'}[alignment[1]];const spacing=value.match(/s([\d.]+)/);if(spacing)paragraphs.at(-1).lineSpacing=Number(spacing[1])}
  else if(code==='A'&&value==='1')continue
  else unsupported=`This MTEXT formatting control is not editable: ${code}`
 }
 return {doc:normalizeRichText({paragraphs},defaults),reason:unsupported}
}
