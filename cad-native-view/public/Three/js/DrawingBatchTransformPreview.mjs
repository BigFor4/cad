import { BufferAttribute, Matrix4 } from '../build/three.module.js'

// A CAD command applies the same world delta to every selected root. Upload
// membership once, then change one uniform per batch while the pointer moves.
export function createBatchTransformPreview(targets) {
  const batches = new Map(), sources = new Set()
  const roots = new Set(targets)
  const hasSelectedAncestor = object => {
    for (let p=object;p;p=p.parent) if(roots.has(p)) return true
    return false
  }
  const anchor = targets[0]
  anchor?.updateWorldMatrix(true,false)
  const original = anchor?.matrixWorld.clone().invert()
  for(const root of targets) root.traverse(source=>{
    const record=source.odaMergedRecord, batch=record?.renderObject
    if(!batch?.material?.odaPreviewMatrix || hasSelectedAncestor(batch))return
    let state=batches.get(batch)
    if(!state){
      let weights=batch.geometry.getAttribute('odaTransformWeight')
      const created=!weights
      if(!weights){weights=new BufferAttribute(new Uint8Array(batch.geometry.attributes.position.count),1);batch.geometry.setAttribute('odaTransformWeight',weights)}
      state={weights,records:[],culled:batch.frustumCulled,created};batches.set(batch,state);batch.frustumCulled=false
    }
    sources.add(source);state.records.push(record)
  })
  for(const [batch,{weights,records,created}] of batches){
    const previous=batch.odaTransformWeightRecords||[]
    const unchanged=!created&&previous.length===records.length&&records.every(record=>previous.includes(record))
    if(unchanged)continue
    for(const record of previous){weights.array.fill(0,record.vertexOffset,record.vertexOffset+record.vertexCount);weights.addUpdateRange(record.vertexOffset,record.vertexCount)}
    for(const record of records){weights.array.fill(1,record.vertexOffset,record.vertexOffset+record.vertexCount);weights.addUpdateRange(record.vertexOffset,record.vertexCount)}
    weights.needsUpdate=true
    batch.odaTransformWeightRecords=records.slice()
  }
  return {
    covers: source=>sources.has(source),
    update(){
      if(!anchor)return
      anchor.updateWorldMatrix(true,false)
      const delta=new Matrix4().multiplyMatrices(anchor.matrixWorld,original)
      for(const [batch] of batches){batch.updateWorldMatrix(true,false);batch.material.odaPreviewMatrix.value.copy(batch.matrixWorld).invert().multiply(delta).multiply(batch.matrixWorld)}
    },
    dispose(){
      for(const [batch,{weights,records,culled}] of batches){
        // Keep the current source mask on the batch and reuse it for the next
        // transform of the same selection. An identity uniform makes the mask
        // invisible between commands; a changed selection swaps ranges once.
        batch.material.odaPreviewMatrix.value.identity();batch.frustumCulled=culled
      }
      batches.clear();sources.clear()
    }
  }
}
