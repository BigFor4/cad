import {Box3, Frustum, Matrix4} from '../build/three.module.js';

// Only copied bounds cross the worker boundary; renderer buffers stay owned
// by the viewport. Each row stores a box, child offsets and a leaf range.
export function buildSnapBoundsTree(boxes) {
  const nodes=[], order=[];
  const build=ids=>{
    const offset=nodes.length;
    const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for(const id of ids)for(let axis=0;axis<3;axis++) {
      bounds[axis]=Math.min(bounds[axis],boxes[id*6+axis]);
      bounds[axis+3]=Math.max(bounds[axis+3],boxes[id*6+axis+3]);
    }
    nodes.push(...bounds,-1,-1,0,0);
    if(ids.length<=16){nodes[offset+8]=order.length;nodes[offset+9]=ids.length;order.push(...ids);}
    else {
      let axis=0;for(let k=1;k<3;k++)if(bounds[k+3]-bounds[k]>bounds[axis+3]-bounds[axis])axis=k;
      ids.sort((a,b)=>(boxes[a*6+axis]+boxes[a*6+axis+3])-(boxes[b*6+axis]+boxes[b*6+axis+3]) || a-b);
      const middle=ids.length>>1;
      nodes[offset+6]=build(ids.slice(0,middle));nodes[offset+7]=build(ids.slice(middle));
    }
    return offset;
  };
  if(boxes.length)build(Array.from({length:boxes.length/6},(_,i)=>i));
  return {nodes:new Float64Array(nodes),order:new Uint32Array(order)};
}

export function querySnapBoundsTree(tree,sources,pointer,view,aperture) {
  if(!tree?.nodes.length)return [];
  const {camera,viewportRectCss:rect}=view;
  if(!rect.width||!rect.height)return [];
  camera.updateMatrixWorld(true);
  const x=(pointer.x-rect.left)*2/rect.width-1,y=1-(pointer.y-rect.top)*2/rect.height;
  const sx=rect.width/(2*aperture),sy=rect.height/(2*aperture);
  const crop=new Matrix4().set(sx,0,0,-x*sx,0,sy,0,-y*sy,0,0,1,0,0,0,0,1);
  const frustum=new Frustum().setFromProjectionMatrix(crop.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse));
  return querySnapBoundsFrustum(tree,sources,frustum);
}

export function querySnapBoundsFrustum(tree,sources,frustum) {
  if(!tree?.nodes.length)return [];
  const box=new Box3(),stack=[0],result=[],{nodes,order}=tree;
  while(stack.length){
    const i=stack.pop();box.min.fromArray(nodes,i);box.max.fromArray(nodes,i+3);
    if(!frustum.intersectsBox(box))continue;
    if(nodes[i+6]<0)for(let j=0;j<nodes[i+9];j++)result.push(order[nodes[i+8]+j]);
    else stack.push(nodes[i+6],nodes[i+7]);
  }
  return result.sort((a,b)=>a-b).map(i=>sources[i]);
}
