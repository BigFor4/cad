// The hosted ODA worker can terminate with a native access violation even for
// a DWG that succeeds unchanged on the next worker. Retry that observed failure
// once, retaining the same upload/version and font references.
export async function waitForDrawingProcessing (file, client, geometryParameters, onStatus) {
  await file.waitForDone(['geometryGltf', 'properties'], true, {interval: 1000})
  let reason = ''
  if (file.status.geometryGltf?.state === 'failed' && file.status.geometryGltf.jobId) {
    const job = await client.getJob(file.status.geometryGltf.jobId)
    reason = job.statusMessage || ''
    if (reason.includes('-1073741819')) {
      onStatus?.('ODA geometry worker stopped; retrying processing once')
      await file.extractGeometry('gltf', geometryParameters)
      await file.waitForDone('geometryGltf', true, {interval: 1000})
    }
  }
  if (file.status.geometryGltf?.state !== 'done') throw new Error(`GLTF geometry extraction failed${reason ? `: ${reason}` : ''}`)
  if (file.status.properties?.state !== 'done') throw new Error('Object properties extraction failed')
}
