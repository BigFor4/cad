// Collapse synchronous signal bursts into one draw of the latest scene state.
export function createDrawingRenderScheduler (draw, requestFrame = requestAnimationFrame) {
  let pending = false
  return () => {
    if (pending) return
    pending = true
    requestFrame(() => {
      pending = false
      draw()
    })
  }
}
