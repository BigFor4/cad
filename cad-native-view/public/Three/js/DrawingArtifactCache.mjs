// Conversion outputs are immutable per user, version and geometry job.
export function drawingArtifactKey (scope, file, kind, model = null) {
  const revision = kind === 'appearance' ? '' : file.status?.[kind === 'tree' ? 'properties' : 'geometryGltf']?.jobId
  return JSON.stringify([3, scope, file.id, file.version ?? file.activeVersion, kind, revision || '', kind === 'tree' ? file.status?.geometryGltf?.jobId || '' : '', model?.id || '', model?.database || ''])
}

const BINARY_TYPES = new Set(['ArrayBuffer','Int8Array','Uint8Array','Uint8ClampedArray','Int16Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array'])
// Large GLTFs exceed Chromium's limit for a single IndexedDB value. Keep
// binary attributes outside the node metadata, in bounded binary records.
function encodeBinary (value, partSize) {
  const parts = [], seen = new WeakMap()
  let current, offset = 0
  const visit = source => {
    if (typeof source === 'number' && (!Number.isFinite(source) || Object.is(source,-0))) return {__odaNumber:String(source),negativeZero:Object.is(source,-0)}
    if (!source || typeof source !== 'object') return source
    if (seen.has(source)) return seen.get(source)
    if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
      const bytes = source instanceof ArrayBuffer ? new Uint8Array(source) : new Uint8Array(source.buffer,source.byteOffset,source.byteLength)
      const ranges = [], result = { __odaBinary: source instanceof ArrayBuffer ? 'ArrayBuffer' : source.constructor.name, ranges }
      seen.set(source,result)
      for (let cursor=0;cursor<bytes.length;) {
        offset=Math.ceil(offset/8)*8
        if (!current || offset>=partSize) { current=new Uint8Array(partSize);parts.push(current);offset=0 }
        const length=Math.min(bytes.length-cursor,partSize-offset)
        current.set(bytes.subarray(cursor,cursor+length),offset)
        ranges.push({part:parts.length-1,offset,length});offset+=length;cursor+=length
      }
      return result
    }
    const result=Array.isArray(source)?[]:{}
    seen.set(source,result)
    for(const key of Object.keys(source))result[key]=visit(source[key])
    return result
  }
  const encoded=visit(value)
  if(parts.length)parts[parts.length-1]=current.subarray(0,offset)
  return {value:encoded,parts}
}
function decodeBinary (value, parts) {
  const seen=new WeakMap(),binary=new Map()
  const visit=source=>{
    if(!source||typeof source!=='object')return source
    if(Object.hasOwn(source,'__odaNumber'))return source.negativeZero?-0:Number(source.__odaNumber)
    if(seen.has(source))return seen.get(source)
    if(BINARY_TYPES.has(source.__odaBinary)&&Array.isArray(source.ranges)){
      const identity=source.__odaBinary+JSON.stringify(source.ranges)
      if(binary.has(identity))return binary.get(identity)
      const size=source.ranges.reduce((sum,range)=>sum+range.length,0)
      const buffer=new ArrayBuffer(size),bytes=new Uint8Array(buffer)
      let cursor=0
      for(const range of source.ranges){
        bytes.set(new Uint8Array(parts[range.part],range.offset,range.length),cursor);cursor+=range.length
      }
      const result=source.__odaBinary==='ArrayBuffer'?buffer:new globalThis[source.__odaBinary](buffer)
      binary.set(identity,result);seen.set(source,result);return result
    }
    const result=Array.isArray(source)?[]:{}
    seen.set(source,result)
    for(const key of Object.keys(source))result[key]=visit(source[key])
    return result
  }
  return visit(value)
}
export function createDrawingArtifactCache (storage, maxBytes = 768 * 1024 * 1024, onError = () => {}, partSize = 32 * 1024 * 1024) {
  let writes=Promise.resolve(),serial=0
  const remove=async entry=>{await storage.removeItem(entry.key);for(const part of entry.parts||[])await storage.removeItem(part)}
  return {
    async get(key){
      try{
        const record=await storage.getItem(key)
        if(!record)return null
        if(!record.parts)return record.value
        const parts=await Promise.all(record.parts.map(part=>storage.getItem(part)))
        if(parts.some(part=>!part))return null
        const value=record.json?JSON.parse(await record.json.text()):record.value
        return decodeBinary(value,parts)
      }catch(error){onError(error);return null}
    },
    put(key,value,bytes){
      writes=writes.catch(()=>{}).then(async()=>{
        if(bytes>maxBytes)return false
        const index=(await storage.getItem('index'))||[],previous=index.find(entry=>entry.key===key)
        const keep=index.filter(entry=>entry.key!==key)
        let total=keep.reduce((sum,entry)=>sum+entry.bytes,0)+bytes
        while(keep.length&&(total>maxBytes||keep.length>=12)){const oldest=keep.shift();await remove(oldest);total-=oldest.bytes}
        const encoded=encodeBinary(value,partSize),parts=[]
        const prefix=`${key}:binary:${Date.now()}:${++serial}`
        try{
          for(let i=0;i<encoded.parts.length;i++){
            const part=`${prefix}:${i}`;parts.push(part)
            const data=encoded.parts[i]
            await storage.setItem(part,data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength))
          }
          await storage.setItem(key,{json:new Blob([JSON.stringify(encoded.value)],{type:'application/json'}),parts})
          await storage.setItem('index',[...keep,{key,bytes,parts}])
          for(const part of previous?.parts||[])await storage.removeItem(part)
          return true
        }catch(error){for(const part of parts)await storage.removeItem(part);throw error}
      }).catch(error=>{onError(error);return false})
      return writes
    }
  }
}
