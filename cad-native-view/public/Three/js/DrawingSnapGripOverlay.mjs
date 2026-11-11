import { tr } from './DrawingI18n.mjs';
// Dense selections use five shared SVG paths instead of thousands of DOM
// nodes. Hit testing continues to use the complete spatial snap index.
export function createDrawingSnapGripOverlay(parent) {
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),paths=new Map(),commands=new Map()
 svg.classList.add('oda-selection-grip-overlay');svg.setAttribute('aria-label',tr('runtime.selectionSnapPoints','Selection snap points'))
 svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none'
 svg.setAttribute('fill','none');svg.setAttribute('stroke','#bfe9ff');svg.setAttribute('stroke-width','1.4')
 for(const type of ['endpoint','midpoint','center','geometricCenter','quadrant']){
  const path=document.createElementNS(ns,'path');path.dataset.snapType=type;paths.set(type,path);svg.appendChild(path)
 }
 parent.appendChild(svg)
 return {
  begin(width,height,visible){
   svg.style.display=visible?'block':'none'
   if(!visible)return
   svg.setAttribute('viewBox',`0 0 ${width} ${height}`)
   for(const type of paths.keys())commands.set(type,[])
  },
  point(x,y,type){
   x=Math.round(x*10)/10;y=Math.round(y*10)/10
   let d
   if(type==='midpoint')d=`M${x},${y-5}l5,9h-10Z`
   else if(type==='quadrant')d=`M${x},${y-5}l5,5l-5,5l-5,-5Z`
   else if(type==='center'||type==='geometricCenter'){d=`M${x+4},${y}a4,4 0 1,0 -8,0a4,4 0 1,0 8,0`;if(type==='geometricCenter')d+=`M${x-6},${y}h12M${x},${y-6}v12`}
   else d=`M${x-4},${y-4}h8v8h-8Z`
   commands.get(type)?.push(d)
  },
  end(){for(const [type,path] of paths)path.setAttribute('d',commands.get(type).join(' '))}
 }
}
