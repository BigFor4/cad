// Yield between bounded groups of independent parser jobs. Node/skin jobs can
// depend on children, so only leaf mesh jobs use this queue (avoids deadlock).
import { scheduleDrawingTask } from './DrawingYield.mjs'

export function createDrawingTaskQueue (concurrency = 64, schedule = scheduleDrawingTask) {
  let items = [], cursor = 0, active = 0, scheduled = false
  const requestPump = () => {
    if (scheduled || active >= concurrency || cursor >= items.length) return
    scheduled = true
    schedule(pump)
  }
  function pump () {
    scheduled = false
    let started = 0
    while (active < concurrency && cursor < items.length && started++ < concurrency) {
      const item = items[cursor]
      items[cursor++] = null
      active++
      const finish = (success, value) => {
        active--
        if (success) item.resolve(value)
        else item.reject(value)
        requestPump()
      }
      try { Promise.resolve(item.task()).then(value => finish(true, value), error => finish(false, error)) }
      catch (error) { finish(false, error) }
    }
    if (cursor === items.length) { items = []; cursor = 0 }
    requestPump()
  }
  return {
    run (task) {
      return new Promise((resolve, reject) => { items.push({ task, resolve, reject }); requestPump() })
    }
  }
}
