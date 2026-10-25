import { BufferGeometry, LineBasicMaterial, LineSegments, Matrix4, Vector3, Mesh, MeshBasicMaterial, DoubleSide } from '../build/three.module.js'
import { nativePolylinePath } from './DrawingNativeCurves.mjs'

export function geometryEditVisual (source, geometry, preview = false) {
  const descriptor=JSON.parse(JSON.stringify(source.userData.drawingDescriptor))
  source.updateWorldMatrix(true,false)
  const frame=source.matrixWorld.clone().multiply(new Matrix4().fromArray(descriptor.sceneToLocal))
  const local=p=>new Vector3(-p.x,descriptor.topProjection?0:p.z||0,p.y).applyMatrix4(frame)
  let path=[]
  if(geometry.kind==='line')path=[geometry.start,geometry.end]
  if(geometry.kind==='circle')path=Array.from({length:129},(_,i)=>({x:geometry.center.x+geometry.radius*Math.cos(i*Math.PI/64),y:geometry.center.y+geometry.radius*Math.sin(i*Math.PI/64),z:geometry.center.z}))
  if(geometry.kind==='polyline') {
    const native=nativePolylinePath({points:geometry.vertices.map(p=>[p.x,p.y,p.z||0]),bulges:geometry.bulges,width:0,closed:geometry.closed,units:1})
    path=native?native.points.map(p=>({x:p.x,y:p.y,z:p.z})):geometry.closed?[...geometry.vertices,geometry.vertices[0]]:geometry.vertices
  }
  const points=[];for(let i=0;i+1<path.length;i++)points.push(local(path[i]),local(path[i+1]))
  const original=source.odaMergedOriginalMaterial || source.material
  const color=preview?0xff7a00:source.userData.dwgOriginalColor ?? (Array.isArray(original)?original[0]:original)?.color?.getHex() ?? 0xffffff
  let visual
  if(geometry.kind==='polyline'&&geometry.width>0) {
    // Offset the native centerline, with a miter at each join. Sampling is only
    // for display; exact vertices, bulges and widths remain in the descriptor.
    const closed=geometry.closed,vertices=closed?path.slice(0,-1):path,half=geometry.width/2
    const sides=vertices.map((p,i)=>{
      const a=vertices[i?i-1:closed?vertices.length-1:0],b=vertices[i+1<vertices.length?i+1:closed?0:i]
      const before=new Vector3(p.x-a.x,p.y-a.y,0).normalize(),after=new Vector3(b.x-p.x,b.y-p.y,0).normalize()
      if(!before.lengthSq())before.copy(after);if(!after.lengthSq())after.copy(before)
      const n=new Vector3(-before.y,before.x,0),next=new Vector3(-after.y,after.x,0),m=n.clone().add(next).normalize(),den=m.dot(next)
      const offset=Math.abs(den)>1e-8?m.multiplyScalar(half/den):next.multiplyScalar(half)
      return [local({...p,x:p.x+offset.x,y:p.y+offset.y}),local({...p,x:p.x-offset.x,y:p.y-offset.y})]
    })
    const triangles=[];for(let i=0;i<sides.length-(closed?0:1);i++){const [a,b]=sides[i],[c,d]=sides[(i+1)%sides.length];triangles.push(a,b,d,a,d,c)}
    visual=new Mesh(new BufferGeometry().setFromPoints(triangles),new MeshBasicMaterial({color,side:DoubleSide,depthTest:false,toneMapped:false}))
  } else visual=new LineSegments(new BufferGeometry().setFromPoints(points),new LineBasicMaterial({color,depthTest:false,toneMapped:false}))
  visual.name=source.name
  visual.userData={...JSON.parse(JSON.stringify(source.userData)),drawingDescriptor:{...descriptor,geometry,sceneToLocal:frame.toArray()},drawingGeometryEdit:{handle:descriptor.source.handle,geometry}}
  visual.renderOrder=1001
  return visual
}

export function editedGeometryForNativeExport (object) {
  const descriptor=object.userData.drawingDescriptor,g=JSON.parse(JSON.stringify(descriptor.geometry))
  object.updateWorldMatrix(true,false)
  const frame=object.matrixWorld.clone().multiply(new Matrix4().fromArray(descriptor.sceneToLocal))
  const map=p=>{const v=new Vector3(-p.x,p.z||0,p.y).applyMatrix4(frame);return {x:-v.x,y:v.z,z:v.y}}
  if(g.kind==='line'){g.start=map(g.start);g.end=map(g.end)}
  if(g.kind==='circle'){const edge=map({...g.center,x:g.center.x+g.radius}),center=map(g.center);g.radius=Math.hypot(edge.x-center.x,edge.y-center.y);g.center=center}
  if(g.kind==='polyline'){g.vertices=g.vertices.map(map);const origin=new Vector3().applyMatrix4(frame),edge=new Vector3(1,0,0).applyMatrix4(frame),factor=edge.distanceTo(origin);if(g.width)g.width*=factor;for(const key of ['startWidths','endWidths'])if(g[key])g[key]=g[key].map(w=>w*factor)}
  return g
}
