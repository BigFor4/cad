// Mouse coordinates are rounded to CSS pixels. Admit nearby antialiased glyphs,
// while keeping blank paragraph space unselectable, regardless of zoom or DPR.
export function hasOpaqueTextPixel(canvas, x, y, screenSize, aperture = 2) {
  const context = canvas.getContext('2d')
  x = Math.max(0, Math.min(canvas.width - 1, Math.floor(x)))
  y = Math.max(0, Math.min(canvas.height - 1, Math.floor(y)))
  if (context.getImageData(x, y, 1, 1).data[3] >= 16) return true
  const rx = Math.min(8, Math.max(1, Math.ceil(aperture * canvas.width / Math.max(1, screenSize.width))))
  const ry = Math.min(8, Math.max(1, Math.ceil(aperture * canvas.height / Math.max(1, screenSize.height))))
  const left = Math.max(0, x - rx), top = Math.max(0, y - ry)
  const right = Math.min(canvas.width, x + rx + 1), bottom = Math.min(canvas.height, y + ry + 1)
  const pixels = context.getImageData(left, top, right - left, bottom - top).data
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] >= 16) return true
  return false
}
