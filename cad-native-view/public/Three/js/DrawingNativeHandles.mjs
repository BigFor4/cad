// CAD handles are unsigned 64-bit values, often larger than JS's exact Number
// range. Never round them through parseInt/Number when matching GLTF strings.
export function decimalDrawingHandle (hex) {
  return BigInt(`0x${String(hex).replace(/^0x/i, '')}`).toString(10)
}
