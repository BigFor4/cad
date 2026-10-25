// Filled CAD masks cover every point inside their rectangle. A nearby glyph
// must remain pickable even when the mask has an exact triangle hit.
export function compareDrawingPickCandidates (first, second) {
  return Number(Boolean(first.background)) - Number(Boolean(second.background)) ||
    first.distance - second.distance || Number(Boolean(second.text)) - Number(Boolean(first.text))
}
