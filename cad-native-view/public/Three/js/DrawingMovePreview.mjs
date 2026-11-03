import {Group,Mesh,Line,LineLoop,LineSegments,Points,Sprite,BufferGeometry,BufferAttribute,LineBasicMaterial,MeshBasicMaterial,DoubleSide,LineDashedMaterial,Matrix4,Vector3} from '../build/three.module.js'

// Above this many ghost sources the preview merges plain line/mesh sources
// into one world-space buffer per primitive kind: one draw call instead of
// one per selected entity, which kept a bulk Move preview at ~1 fps.
export const MOVE_PREVIEW_MERGE_THRESHOLD=256
const GHOST_COLOR=0x00d5ff,GHOST_OPACITY=.55

function ghostMaterial(material){
 const copy=material.clone();copy.color?.setHex(GHOST_COLOR);copy.vertexColors=false;copy.transparent=true;copy.opacity=GHOST_OPACITY;copy.depthTest=false;copy.depthWrite=false;copy.toneMapped=false;copy.colorWrite=true
 return copy
}

// Plain sources render identically as one merged ghost: same flat ghost color,
// no texture, default draw range. Anything else keeps its own ghost.
function mergeKind(source,material){
 if(source.isSprite||source.isPoints||Array.isArray(material)||!material)return null
 if(material.isShaderMaterial||material.map||material.alphaMap)return null
 const geometry=source.geometry,position=geometry?.getAttribute('position')
 if(!position||position.itemSize!==3||geometry.isInstancedBufferGeometry||geometry.groups?.length)return null
 if(geometry.drawRange.start!==0||Number.isFinite(geometry.drawRange.count))return null
 if(source.isLine)return material.isLineBasicMaterial&&!material.isLineDashedMaterial?'lines':null
 if(source.isMesh)return material.isMeshBasicMaterial&&!source.isInstancedMesh&&!source.isSkinnedMesh?'triangles':null
 return null
}

function appendWorld(target,position,index,matrix,point){
 target.push(point.fromBufferAttribute(position,index).applyMatrix4(matrix).x,point.y,point.z)
}

function appendSource(buffers,kind,source){
 const geometry=source.geometry,position=geometry.getAttribute('position'),indices=geometry.index,matrix=source.matrixWorld,point=new Vector3()
 const count=indices?indices.count:position.count,at=i=>indices?indices.getX(i):i
 const target=buffers[kind]
 if(kind==='triangles'){for(let i=0;i+2<count;i+=3)for(let k=0;k<3;k++)appendWorld(target,position,at(i+k),matrix,point);return}
 if(source.isLineSegments){for(let i=0;i+1<count;i+=2){appendWorld(target,position,at(i),matrix,point);appendWorld(target,position,at(i+1),matrix,point)}return}
 for(let i=0;i+1<count;i++){appendWorld(target,position,at(i),matrix,point);appendWorld(target,position,at(i+1),matrix,point)}
 if(source.isLineLoop&&count>2){appendWorld(target,position,at(count-1),matrix,point);appendWorld(target,position,at(0),matrix,point)}
}

// Share immutable geometry while keeping all source transforms and batch buffers
// untouched. The preview belongs to sceneHelpers, outside selection and export.
export function createDrawingMovePreview(targets,parent,base,unitsPerPixel=()=>1,{mergeThreshold=MOVE_PREVIEW_MERGE_THRESHOLD}={}) {
 const root=new Group(),visual=new Group(),materials=new Map(),owned=new Set(),ownedGeometry=new Set()
 root.name='Move preview';root.userData.drawingMovePreview=true;root.visible=false
 parent.updateWorldMatrix(true,false);root.matrixAutoUpdate=false;root.matrix.copy(new Matrix4().copy(parent.matrixWorld).invert());root.add(visual)
 const materialFor=material=>{
  if(!material)return material
  if(!materials.has(material)){const copy=ghostMaterial(material);materials.set(material,copy);owned.add(copy)}
  return materials.get(material)
 }
 const sources=[]
 const parentsUpdated=new Set()
 for(const target of targets)target.traverse(source=>{
  if(source.userData?.odaMergedRender||!source.geometry&&!source.isSprite)return
  const record=source.odaMergedRecord
  if(record?!record.visible:!source.visible)return
  for(let p=source.parent;p;p=p.parent)if(!p.visible)return
  if(source.parent&&!parentsUpdated.has(source.parent)){source.parent.updateWorldMatrix(true,false);parentsUpdated.add(source.parent)}
  source.updateWorldMatrix(false,false)
  sources.push(source)
 })
 const merge=sources.length>mergeThreshold
 const buffers={lines:[],triangles:[]}
 for(const source of sources){
  const original=source.odaMergedOriginalMaterial||source.material
  const kind=merge?mergeKind(source,original):null
  if(kind){appendSource(buffers,kind,source);continue}
  // Wide-stroke overlays duplicate their parent line, which is already merged.
  if(merge&&source.userData?.cadRole==='helper'&&original?.isShaderMaterial&&source.parent?.isLine)continue
  const material=Array.isArray(original)?original.map(materialFor):materialFor(original)
  const Type=source.isSprite?Sprite:source.isLineSegments?LineSegments:source.isLineLoop?LineLoop:source.isLine?Line:source.isPoints?Points:Mesh
  const ghost=source.isSprite?new Type(material):new Type(source.geometry,material)
  ghost.matrixAutoUpdate=false;ghost.matrix.copy(source.matrixWorld);ghost.renderOrder=1003;ghost.frustumCulled=false;visual.add(ghost)
 }
 for(const [kind,values] of Object.entries(buffers)){
  if(!values.length)continue
  const geometry=new BufferGeometry();geometry.setAttribute('position',new BufferAttribute(new Float32Array(values),3));ownedGeometry.add(geometry)
  const material=ghostMaterial(kind==='lines'?new LineBasicMaterial():new MeshBasicMaterial({side:DoubleSide}));owned.add(material)
  const ghost=kind==='lines'?new LineSegments(geometry,material):new Mesh(geometry,material)
  ghost.name='Merged move preview';ghost.matrixAutoUpdate=false;ghost.renderOrder=1003;ghost.frustumCulled=false;visual.add(ghost)
 }
 const geometry=new BufferGeometry().setFromPoints([base,base]),lineMaterial=new LineDashedMaterial({color:0x9eb48c,depthTest:false,depthWrite:false,transparent:true,opacity:.8,toneMapped:false}),rubber=new Line(geometry,lineMaterial)
 rubber.name='Move displacement';rubber.renderOrder=1004;rubber.frustumCulled=false;root.add(rubber);parent.add(root)
 return {
  root,
  update(point){
   visual.position.copy(point).sub(base)
   const positions=geometry.attributes.position;positions.setXYZ(1,point.x,point.y,point.z);positions.needsUpdate=true
   const units=Math.max(1e-9,unitsPerPixel());lineMaterial.dashSize=8*units;lineMaterial.gapSize=5*units;rubber.computeLineDistances()
   root.visible=true;root.updateMatrixWorld(true)
  },
  dispose(){parent.remove(root);geometry.dispose();lineMaterial.dispose();for(const material of owned)material.dispose();for(const item of ownedGeometry)item.dispose();root.clear()}
 }
}
