import {Box3,Vector3,Group,ShapePath,ShapeGeometry,Mesh,MeshBasicMaterial} from '../build/three.module.js'
import {loadDrawingOutlineFont} from './DrawingPdfText.mjs'
import {drawingCadFontHeight} from './DrawingNativeTextMetrics.mjs'
import {normalizeRichText,plainRichText,layoutRichText} from './DrawingRichText.mjs'
import {textFrameAttachment,textFrameAnchor} from './DrawingTextEditGeometry.mjs'
import {getDrawingFontUrl} from './TextFontFamilies.mjs'

const states=new WeakMap()
const fontStyle=run=>({fontFamily:run.fontFamily,fontWeight:run.bold?'bold':'normal',fontStyle:run.italic?'italic':'normal'})
const fontKey=run=>getDrawingFontUrl(run.fontFamily,run.bold?'bold':'normal',run.italic?'italic':'normal')
function documentFor(data){
 const doc=data.richText?normalizeRichText(data.richText,data):plainRichText(data.text,data)
 const attachment=textFrameAttachment(data),align=['left','center','right'][(attachment-1)%3]
 const factor=Number(data.nativeTextPropertyEdits?.lineSpacingFactor ?? data.nativeTextProperties?.properties?.find(p=>p.nativeKey==='lineSpacingFactor')?.nativeValue)
 const explicitHeight=data.nativeTextPropertyEdits?.textHeightExplicit ? Number(data.nativeTextPropertyEdits.textHeight) : 0
 const useSpacing=!data.richText || data.nativeTextSourceHandle || data.nativeTextPropertyEdits?.lineSpacingExplicit
 return {version:1,paragraphs:doc.paragraphs.map(p=>({...p,align:data.richText?p.align:align,lineSpacing:useSpacing && factor>0?factor*5/3*(data.nativeTextSourceHandle?1:data.authoredTextCapScale || 1):(!data.richText && data.nativeTextSourceHandle ? 5/3 : p.lineSpacing),runs:explicitHeight>0?p.runs.map(r=>({...r,textSize:explicitHeight})):p.runs}))}
}
export async function prepareTextFrameRenderer(object,loadFont=loadDrawingOutlineFont){
 const previous=states.get(object),fonts=previous?.fonts || new Map(),glyphs=previous?.glyphs || new Map()
 for(const run of documentFor(object.userData).paragraphs.flatMap(p=>p.runs))if(!fonts.has(fontKey(run)))fonts.set(fontKey(run),await loadFont(fontStyle(run)))
 object.userData.textFontCapScales=Object.fromEntries(documentFor(object.userData).paragraphs.flatMap(p=>p.runs).map(run=>[JSON.stringify([run.fontFamily,Boolean(run.bold),Boolean(run.italic)]),drawingCadFontHeight(fonts.get(fontKey(run)))]))
 states.set(object,{fonts,glyphs})
}
export function hasTextFrameRenderer(object){return states.has(object)}
export function renderTextFrame(object){
 const state=states.get(object)
 if(!state)throw new Error('Text outline fonts are not ready.')
 const data=object.userData,doc=documentFor(data),attachment=textFrameAttachment(data),anchor=textFrameAnchor(data.editData.points,attachment)
 const fontFor=run=>state.fonts.get(fontKey(run)),sizeFor=run=>run.textSize/(data.nativeTextSourceHandle?drawingCadFontHeight(fontFor(run)):1)
 const widthFactor=Number(data.nativeTextWidthFactor)||1
 const measure=(text,run)=>fontFor(run).getAdvanceWidth(text,sizeFor(run),{kerning:true})*widthFactor
 const requestedWidth=Math.abs(data.editData.points[1].x-data.editData.points[0].x),requestedHeight=Math.abs(data.editData.points[1].z-data.editData.points[0].z)
 const width=Math.max(.001,requestedWidth),authoredLayout=!data.nativeTextSourceHandle && data.richTextLayout,padding=authoredLayout?Math.max(0,Number(authoredLayout.padding)||0):0
 const layout=layoutRichText(doc,Math.max(.001,width-2*padding),measure,{breakLongWords:!data.nativeTextSourceHandle}),visual=new Group(),lines=[]
 for(const run of layout.runs){
  const font=fontFor(run),em=sizeFor(run),key=JSON.stringify([fontKey(run),run.text,em,run.color,run.underline,widthFactor])
  let template=state.glyphs.get(key)
  if(!template){
   const path=new ShapePath()
   for(const c of font.getPath(run.text,0,0,em).commands){
    if(c.type==='M')path.moveTo(c.x,-c.y)
    if(c.type==='L')path.lineTo(c.x,-c.y)
    if(c.type==='Q')path.quadraticCurveTo(c.x1,-c.y1,c.x,-c.y)
    if(c.type==='C')path.bezierCurveTo(c.x1,-c.y1,c.x2,-c.y2,c.x,-c.y)
    if(c.type==='Z')path.currentPath.closePath()
   }
   if(run.underline){const width=measure(run.text,run)/widthFactor,y=-em*.12;path.moveTo(0,y);path.lineTo(width,y);path.lineTo(width,y-em*.045);path.lineTo(0,y-em*.045);path.currentPath.closePath()}
   const geometry=new ShapeGeometry(path.toShapes(),24);geometry.rotateX(Math.PI/2);geometry.scale(-widthFactor,1,1)
   // Shape (x,y) becomes drawing (x,0,z), with positive font ascent in +Z.
   template=new Mesh(geometry,new MeshBasicMaterial({color:run.color,side:2,depthTest:false,depthWrite:false,toneMapped:false}))
   template.userData={markupTextOutline:true,odaDrawingRole:'text',textFrameGlyph:true}
   state.glyphs.set(key,template)
  }
  const mesh=template.clone();mesh.position.set(-run.x,0,-run.baseline-(authoredLayout?0:run.height*.1));mesh.renderOrder=1001;visual.add(mesh)
  lines.push({text:run.text,height:run.height,fontFamily:run.fontFamily,fontWeight:run.bold?'bold':'normal',fontStyle:run.italic?'italic':'normal',textColor:run.color,fontUnderline:run.underline,point:mesh.position.clone()})
 }
 visual.updateMatrixWorld(true)
 const bounds=new Box3().setFromObject(visual),contentHeight=bounds.isEmpty()?data.textSize:bounds.max.z-bounds.min.z
 const height=Math.max(.001,requestedHeight,data.nativeMTextSplit?contentHeight:0),h=((attachment-1)%3)/2,v=Math.floor((attachment-1)/3)/2
 const points=[new Vector3(anchor.x-(1-h)*width,0,anchor.z-(1-v)*height),new Vector3(anchor.x+h*width,0,anchor.z+v*height)]
 const shift=authoredLayout
  ?new Vector3(points[1].x-padding,0,points[1].z-padding-(height-2*padding-layout.height)*v)
  :new Vector3(points[1].x,0,points[1].z-(height-contentHeight)*v-(bounds.isEmpty()?0:bounds.max.z))
 for(const child of visual.children)child.position.add(shift)
 for(const line of lines)line.point.add(shift)
 visual.updateMatrixWorld(true)
 return{visual,points,lines,doc,attachment,lineCount:new Set(layout.runs.map(run=>run.baseline)).size || 1}
}
