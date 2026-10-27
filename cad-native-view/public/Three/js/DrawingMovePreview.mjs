import {Group,Mesh,Line,LineLoop,LineSegments,Points,Sprite,BufferGeometry,LineDashedMaterial,Matrix4} from '../build/three.module.js'

// Share immutable geometry while keeping all source transforms and batch buffers
// untouched. The preview belongs to sceneHelpers, outside selection and export.
export function createDrawingMovePreview(targets,parent,base,unitsPerPixel=()=>1) {
 const root=new Group(),visual=new Group(),materials=new Map(),owned=new Set()
 root.name='Move preview';root.userData.drawingMovePreview=true;root.visible=false
 parent.updateWorldMatrix(true,false);root.matrixAutoUpdate=false;root.matrix.copy(new Matrix4().copy(parent.matrixWorld).invert());root.add(visual)
 const materialFor=material=>{
  if(!material)return material
  if(!materials.has(material)){
   const copy=material.clone();copy.color?.setHex(0x00d5ff);copy.vertexColors=false;copy.transparent=true;copy.opacity=.55;copy.depthTest=false;copy.depthWrite=false;copy.toneMapped=false;copy.colorWrite=true
   materials.set(material,copy);owned.add(copy)
  }
  return materials.get(material)
 }
 for(const target of targets)target.traverse(source=>{
  if(source.userData?.odaMergedRender||!source.geometry&&!source.isSprite)return
  const record=source.odaMergedRecord
  if(record?!record.visible:!source.visible)return
  for(let p=source.parent;p;p=p.parent)if(!p.visible)return
  source.updateWorldMatrix(true,false)
  const original=source.odaMergedOriginalMaterial||source.material,material=Array.isArray(original)?original.map(materialFor):materialFor(original)
  const Type=source.isSprite?Sprite:source.isLineSegments?LineSegments:source.isLineLoop?LineLoop:source.isLine?Line:source.isPoints?Points:Mesh
  const ghost=source.isSprite?new Type(material):new Type(source.geometry,material)
  ghost.matrixAutoUpdate=false;ghost.matrix.copy(source.matrixWorld);ghost.renderOrder=1003;ghost.frustumCulled=false;visual.add(ghost)
 })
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
  dispose(){parent.remove(root);geometry.dispose();lineMaterial.dispose();for(const material of owned)material.dispose();root.clear()}
 }
}
