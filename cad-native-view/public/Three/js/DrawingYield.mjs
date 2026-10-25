let channel, callbacks = [], head = 0, pending = false

// Yield to input/paint without the nested/background timer clamp. Keep a
// timer fallback for Node and browsers without the scheduling APIs.
export function scheduleDrawingTask (callback) {
  if (typeof globalThis.scheduler?.yield === 'function') {
    globalThis.scheduler.yield().then(callback, () => setTimeout(callback, 0))
    return
  }
  const isNode = typeof process !== 'undefined' && process.versions?.node
  if (typeof MessageChannel === 'undefined' || isNode) { setTimeout(callback, 0); return }
  if (!channel) {
    channel = new MessageChannel()
    channel.port1.onmessage = () => {
      pending = false
      const task = callbacks[head++]
      try { task() } finally {
        if (head === callbacks.length) { callbacks = []; head = 0 }
        if (head < callbacks.length && !pending) { pending = true; channel.port2.postMessage(0) }
      }
    }
  }
  callbacks.push(callback)
  if (!pending) { pending = true; channel.port2.postMessage(0) }
}

export function yieldDrawingTask () { return new Promise(scheduleDrawingTask) }
