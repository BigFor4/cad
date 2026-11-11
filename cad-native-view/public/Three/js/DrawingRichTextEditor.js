import { Editor, Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Underline from '@tiptap/extension-underline'
import { TEXT_FONT_FAMILIES, supportsDrawingFontStyle, getDrawingFontCss, loadDrawingFonts } from './TextFontFamilies.mjs'
import { enhanceDrawingFontSelect } from './DrawingFontSelect.mjs'
import { normalizeRichText, plainRichText, richTextValue } from './DrawingRichText.mjs'
import { tr, bindText, onRelabel } from './DrawingI18n.mjs';

export function createDrawingRichTextEditor (element, { document: saved, text, defaults, pixelsPerUnit, onError }) {
  element.style.setProperty('--oda-text-pixels-per-unit',String(pixelsPerUnit))
  // Decorations keep the selected range visible while a formatting field has
  // focus. They never enter the document or PDF/DWG export data.
  const PersistentSelection=Extension.create({name:'cadPersistentSelection',addProseMirrorPlugins(){return [new Plugin({props:{decorations(state){
    const {from,to}=state.selection
    return from===to ? null : DecorationSet.create(state.doc,[Decoration.inline(from,to,{'class':'oda-persisted-text-selection',style:'background-color:rgba(40,92,168,.72);color:#fff;'})])
  }}})]}})
  const initial=normalizeRichText(saved || plainRichText(text,defaults),defaults)
  const Typography=Extension.create({name:'cadTypography',addGlobalAttributes(){return [
    {types:['textStyle'],attributes:{
      fontFamily:{default:null,parseHTML:el=>el.getAttribute('data-cad-font'),renderHTML:a=>a.fontFamily ? {'data-cad-font':a.fontFamily,style:`font-family:${getDrawingFontCss(a.fontFamily)}`} : {}},
      textSize:{default:null,parseHTML:el=>Number(el.getAttribute('data-cad-size'))||null,renderHTML:a=>a.textSize ? {'data-cad-size':a.textSize,style:`font-size:calc(var(--oda-text-pixels-per-unit) * ${a.textSize}px)`} : {}}
    }},
    {types:['paragraph'],attributes:{
      textAlign:{default:'left',parseHTML:el=>el.style.textAlign||'left',renderHTML:a=>({style:`text-align:${a.textAlign};margin:0;min-height:1em`})},
      lineSpacing:{default:1.25,parseHTML:el=>Number(el.getAttribute('data-cad-spacing'))||1.25,renderHTML:a=>({'data-cad-spacing':a.lineSpacing,style:`line-height:${a.lineSpacing}`})}
    }}
  ]}})
  const content={type:'doc',content:initial.paragraphs.map(p=>({type:'paragraph',attrs:{textAlign:p.align,lineSpacing:p.lineSpacing},content:p.runs.filter(r=>r.text).flatMap(r=>{
    const marks=[{type:'textStyle',attrs:{fontFamily:r.fontFamily,textSize:r.textSize,color:r.color}}]
    if(r.bold)marks.push({type:'bold'});if(r.italic)marks.push({type:'italic'});if(r.underline)marks.push({type:'underline'})
    return r.text.split('\n').flatMap((text,index)=>[...(index?[{type:'hardBreak'}]:[]),...(text?[{type:'text',text,marks}]:[])])
  })}))}
  // Tiptap merges editorProps.attributes as an object; a language change re-sends it (onRelabel).
  const textboxAttributes=()=>({class:'oda-rich-text-content',role:'textbox','aria-label':tr('textRuntime.drawingText','Drawing text'),'aria-multiline':'true',style:'outline:none;min-height:100%;white-space:pre-wrap;overflow-wrap:anywhere;'})
  const rich=new Editor({element,extensions:[StarterKit.configure({heading:false,bulletList:false,orderedList:false,listItem:false,blockquote:false,codeBlock:false,code:false,horizontalRule:false,strike:false}),TextStyle,Color,Underline,Typography,PersistentSelection],content,editorProps:{attributes:textboxAttributes()}})
  if(!rich.getText()) { rich.commands.setMark('textStyle',{fontFamily:defaults.fontFamily||'Arial',textSize:defaults.textSize||2,color:defaults.textColor||'#ffffff'}); if(defaults.fontWeight==='bold')rich.commands.setBold(); if(defaults.fontStyle==='italic')rich.commands.setItalic(); if(defaults.fontUnderline)rich.commands.setUnderline() }
  const getDocument=()=>normalizeRichText({paragraphs:rich.getJSON().content.map(p=>({align:p.attrs?.textAlign,lineSpacing:p.attrs?.lineSpacing,runs:(p.content||[]).map(n=>{
    const style=n.marks?.find(m=>m.type==='textStyle')?.attrs || {}
    return {text:n.type==='hardBreak'?'\n':n.text||'',fontFamily:style.fontFamily || defaults.fontFamily,textSize:style.textSize || defaults.textSize,color:style.color || defaults.textColor,bold:!!n.marks?.some(m=>m.type==='bold'),italic:!!n.marks?.some(m=>m.type==='italic'),underline:!!n.marks?.some(m=>m.type==='underline')}
  })}))},defaults)
  const stopRelabel=onRelabel(()=>{if(!rich.isDestroyed)rich.setOptions({editorProps:{...rich.options.editorProps,attributes:textboxAttributes()}})})
  Object.defineProperty(element,'value',{get:()=>richTextValue(getDocument())})
  element.focus=()=>rich.view.focus()
  const toolbar=document.createElement('div'); toolbar.className='oda-rich-text-toolbar';toolbar.setAttribute('role','toolbar');bindText(toolbar,{'aria-label':['textRuntime.formatting','Text selection formatting']})
  toolbar.style.cssText='position:absolute;z-index:1010;top:8px;left:8px;right:8px;display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:7px;background:#202830;border:1px solid #56616c;border-radius:4px;color:#fff;font:12px Arial;max-width:850px;box-sizing:border-box;'
  const addField=([key,fallback],field)=>{const label=document.createElement('label');label.append(bindText(document.createElement('span'),{textContent:[key,fallback]}),' ',field);toolbar.appendChild(label);field.style.cssText='height:26px;background:#10171e;color:#fff;border:1px solid #748695;border-radius:2px;padding:2px 4px;font:12px Arial;max-width:170px;';bindText(field,{'aria-label':()=>tr('textRuntime.selected','Selected text {{field}}',{field:tr(key,fallback).toLocaleLowerCase()})});return field}
  const select=(name,options,onChange)=>{const field=document.createElement('select');for(const [value,label] of options){const option=document.createElement('option');option.value=value;if(Array.isArray(label))bindText(option,{textContent:label});else option.textContent=label;field.appendChild(option)}addField(name,field);field.addEventListener('change',()=>onChange(field.value));return field}
  let rememberedSelection=null
  const readSelection=()=>{
    const selection=window.getSelection()
    if(rich.isFocused && selection?.anchorNode && selection.focusNode && rich.view.dom.contains(selection.anchorNode) && rich.view.dom.contains(selection.focusNode)) {
      const anchor=rich.view.posAtDOM(selection.anchorNode,selection.anchorOffset),focus=rich.view.posAtDOM(selection.focusNode,selection.focusOffset)
      return {from:Math.min(anchor,focus),to:Math.max(anchor,focus)}
    }
    return rememberedSelection || {from:rich.state.selection.from,to:rich.state.selection.to}
  }
  const remember=()=>{rememberedSelection=readSelection()}
  rich.on('selectionUpdate',()=>{if(rich.isFocused)remember()})
  toolbar.addEventListener('mousedown',remember,true)
  const applyStyle=async(style,{focus=true}={})=>{
    const activeFamily=style.fontFamily||rich.getAttributes('textStyle').fontFamily||defaults.fontFamily
    style={...style}
    if(!supportsDrawingFontStyle(activeFamily,'bold'))style.fontWeight='normal'
    if(!supportsDrawingFontStyle(activeFamily,'italic'))style.fontStyle='normal'
    const selection=readSelection()
    const sourceDocument=rich.state.doc
    const attrs={};if(style.fontFamily)attrs.fontFamily=style.fontFamily;if(style.textSize)attrs.textSize=Number(style.textSize);if(style.color||style.textColor)attrs.color=style.color||style.textColor
    if(style.fontFamily) loadDrawingFonts(style.fontFamily).then(()=>sync()).catch(error=>onError?.(error))
    if(rich.isDestroyed)return
    let chain=rich.chain();if(focus)chain=chain.focus()
    if(rich.state.doc===sourceDocument)chain=chain.setTextSelection(selection)
    if(Object.keys(attrs).length)chain=chain.setMark('textStyle',attrs)
    if(style.fontWeight!==undefined)chain=style.fontWeight==='bold'?chain.setBold():chain.unsetBold()
    if(style.fontStyle!==undefined)chain=style.fontStyle==='italic'?chain.setItalic():chain.unsetItalic()
    if(style.fontUnderline!==undefined)chain=style.fontUnderline?chain.setUnderline():chain.unsetUnderline()
    if(style.textAlign)chain=chain.updateAttributes('paragraph',{textAlign:style.textAlign})
    if(style.lineSpacing)chain=chain.command(({tr})=>{tr.doc.descendants((node,pos)=>{if(node.type.name==='paragraph')tr.setNodeMarkup(pos,undefined,{...node.attrs,lineSpacing:Number(style.lineSpacing)})});return true})
    chain.run();remember();sync()
  }
  const family=select(['textRuntime.font','Font'],TEXT_FONT_FAMILIES.map(f=>[f,f]),v=>applyStyle({fontFamily:v}))
  const fontPicker=enhanceDrawingFontSelect(family)
  const size=addField(['textRuntime.size','Size'],document.createElement('input'));size.type='number';size.min='0.000001';size.max='1000';size.step='any';size.style.width='64px';size.addEventListener('input',()=>{if(size.checkValidity()&&Number(size.value)>0)applyStyle({textSize:Number(size.value)},{focus:false})})
  const preview=document.createElement('div');preview.className='oda-rich-font-preview-frame';preview.setAttribute('role','region');bindText(preview,{'aria-label':['textRuntime.preview','Text style preview']});preview.style.cssText='order:1;flex:0 0 100%;min-width:0;max-height:180px;overflow:auto;background:#17212a;border:1px solid #46515c;border-radius:3px;padding:6px;box-sizing:border-box;'
  const sample=document.createElement('span');sample.className='oda-rich-font-preview';bindText(sample,{'aria-label':['runtime.fontPreview','Selected text font preview']});sample.textContent='Aa Việt 123';sample.style.cssText='display:inline-block;line-height:1.8;padding:.25em .5em;white-space:nowrap;';preview.appendChild(sample);toolbar.appendChild(preview)
  const color=addField(['textRuntime.color','Color'],document.createElement('input'));color.type='color';color.style.width='36px';color.addEventListener('input',()=>applyStyle({color:color.value}))
  const buttons=[]
  for(const [label,mark,command] of [['B','bold','toggleBold'],['I','italic','toggleItalic'],['U','underline','toggleUnderline']]) {
    const button=document.createElement('button');button.type='button';button.textContent=label;bindText(button,{'aria-label':()=>tr('textRuntime.selected','Selected text {{field}}',{field:tr(`textRuntime.${mark}`,mark).toLocaleLowerCase()})});button.style.cssText='height:26px;min-width:28px;color:white;background:#344452;border:1px solid #748695;border-radius:2px;cursor:pointer;'
    button.addEventListener('mousedown',e=>e.preventDefault());button.addEventListener('click',()=>{const chain=rich.chain().focus();chain.setTextSelection(readSelection());chain[command]().run();remember();sync()});toolbar.appendChild(button);buttons.push([button,mark])
  }
  const align=select(['textRuntime.alignment','Alignment'],[['left',['textRuntime.left','Left']],['center',['textRuntime.center','Center']],['right',['textRuntime.right','Right']],['justify',['textRuntime.justify','Justify']]],v=>applyStyle({textAlign:v}))
  const spacing=select(['textRuntime.spacing','Line spacing'],[['1','1.0'],['1.25','1.25'],['1.5','1.5'],['2','2.0']],v=>applyStyle({lineSpacing:v}))
  const help=document.createElement('small');bindText(help,{textContent:['textRuntime.help','Select text to format · Ctrl+Enter save · Esc cancel']});help.style.cssText='order:2;flex-basis:100%;color:#b9c7d2;font:11px Arial;';toolbar.appendChild(help)
  for(const event of ['mousedown','pointerdown','click','dblclick','keydown'])toolbar.addEventListener(event,e=>e.stopPropagation())
  element.parentNode.appendChild(toolbar)
  function sync(){if(rich.isDestroyed)return;const a=rich.getAttributes('textStyle');family.value=a.fontFamily||defaults.fontFamily||'Arial';if(document.activeElement!==size)size.value=a.textSize||defaults.textSize||2;sample.style.fontFamily=getDrawingFontCss(family.value);sample.style.fontSize=`${Math.max(12,Math.min(64,Number(a.textSize||defaults.textSize||2)*8))}px`;sample.style.fontWeight=rich.isActive('bold')?'bold':'normal';sample.style.fontStyle=rich.isActive('italic')?'italic':'normal';sample.style.color=a.color||defaults.textColor||'#ffffff';sample.title=`${family.value} · ${a.textSize||defaults.textSize||2}`;color.value=a.color||defaults.textColor||'#ffffff';align.value=rich.getAttributes('paragraph').textAlign;spacing.value=String(rich.getAttributes('paragraph').lineSpacing||1.25);for(const [button,mark]of buttons){button.disabled=mark!=='underline'&&!supportsDrawingFontStyle(family.value,mark);button.title=button.disabled?tr('textRuntime.handwritten','This font uses its original handwritten style'):mark;button.style.opacity=button.disabled?'.4':'1';const active=rich.isActive(mark);button.setAttribute('aria-pressed',String(active));button.style.background=active?'#a94e16':'#344452'}}
  rich.on('selectionUpdate',sync);rich.on('transaction',sync);sync()
  return {getDocument,applyStyle,setPixelsPerUnit(value){if(Number.isFinite(value)&&value>0){element.style.setProperty('--oda-text-pixels-per-unit',String(value));element.style.fontSize=`${(rich.getAttributes('textStyle').textSize||defaults.textSize||2)*value}px`}},destroy(){stopRelabel();fontPicker.destroy();rich.destroy();toolbar.remove()},focus(){rich.view.focus()}, loadFonts:()=>Promise.all([...new Set(getDocument().paragraphs.flatMap(p=>p.runs.map(r=>r.fontFamily)))].map(f=>loadDrawingFonts(f)))}
}
