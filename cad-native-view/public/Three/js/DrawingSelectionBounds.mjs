import {Box3,Matrix4,Vector3} from '../build/three.module.js'
// Compute in the entity frame before applying its rotation. Inverting two
// opposite corners of a world AABB does not recover a rotated text box.
export function drawingLocalBounds(object, sources=[object]) {
  object.updateWorldMatrix(true,true)
  const inverse=object.matrixWorld.clone().invert(),bounds=new Box3(),matrix=new Matrix4()
  for(const root of sources)root.traverse(child=>{
    if(child.userData?.odaMergedRender||child.userData?.textBoxFrame)return
    const geometry=child.geometry
    if(!geometry?.getAttribute('position'))return
    child.updateWorldMatrix(true,false)
    if(!geometry.boundingBox)geometry.computeBoundingBox()
    if(!geometry.boundingBox||geometry.boundingBox.isEmpty())return
    matrix.multiplyMatrices(inverse,child.matrixWorld)
    bounds.union(geometry.boundingBox.clone().applyMatrix4(matrix))
  })
  return bounds.isEmpty()?null:[new Vector3(bounds.min.x,bounds.min.y,bounds.min.z),new Vector3(bounds.max.x,bounds.max.y,bounds.max.z)]
}
export function drawingBoxCorners(first,second) {
  return [first.clone(),new Vector3(second.x,first.y,first.z),second.clone(),new Vector3(first.x,second.y,second.z)]
}
export function drawingTextCorners(object,sources=[object]) {
  // Overview glyphs have their rotation baked into their vertices. Retain the
  // native oriented frame instead of recomputing an axis-aligned geometry box.
  const corners=object.userData?.cadTextCorners
  if(corners?.length===4)return corners.map(point=>new Vector3().fromArray(point))
  const bounds=drawingLocalBounds(object,sources)
  return bounds?drawingBoxCorners(...bounds):null
}
