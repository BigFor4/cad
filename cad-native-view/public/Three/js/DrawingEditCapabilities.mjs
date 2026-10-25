export function resolveEditCapabilities ({descriptor,locked=false,multiSelect=false,nonUniform=false}) {
  if(locked)return {operations:[],reason:'The entity or its layer is locked.'}
  if(multiSelect)return {operations:['move','rotate','scale','copy','cut','erase'],reason:'Select one native entity to edit its geometry.'}
  const g=descriptor?.geometry
  if(!g)return {operations:[],reason:descriptor?.reason || 'Exact native parameters are unavailable.'}
  if(descriptor.source?.instancePath?.length)return {operations:['move','rotate','scale'],reason:'Block definitions must not be edited through an instance.'}
  if(nonUniform||Math.abs(g.normal?.[0]||0)+Math.abs(g.normal?.[1]||0)>1e-9||g.kind==='line'&&Math.abs((g.start.z||0)-(g.end.z||0))>1e-9||g.kind==='polyline'&&g.vertices.some(p=>Math.abs((p.z||0)-(g.vertices[0].z||0))>1e-9))return {operations:['move','rotate'],reason:'Geometry editing requires an entity in the drawing plane with uniform parent scale.'}
  return {operations:({line:['endpoint','move','lengthAngle'],circle:['center','radius','diameter'],polyline:['moveVertex','moveSegment','insertVertex','removeVertex','setClosed']})[g.kind]||[],reason:null}
}
