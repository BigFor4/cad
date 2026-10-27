export const DETAIL_BYTE_BUDGET = 128 * 1024 * 1024;
export const DETAIL_ENTITY_BUDGET = 24_000;
interface SizedTile { name: string; count: number; expandedBytes?: number }
export function selectDetailTiles<T extends { tile: SizedTile }>(
  candidates: T[], knownBytes: ReadonlyMap<string, number>,
): T[] {
  const result: T[] = [];
  let bytes = 0, entities = 0;
  for (const candidate of candidates) {
    const tile = candidate.tile;
    const cost = knownBytes.get(tile.name) ?? tile.expandedBytes ??
      Math.max(1024 * 1024, Math.max(0, tile.count) / 6000 * 32 * 1024 * 1024);
    if (!Number.isFinite(cost) || cost < 0 || cost + bytes > DETAIL_BYTE_BUDGET ||
        entities + tile.count > DETAIL_ENTITY_BUDGET) continue;
    result.push(candidate); bytes += cost; entities += tile.count;
    if (result.length === 16) break;
  }
  return result;
}
