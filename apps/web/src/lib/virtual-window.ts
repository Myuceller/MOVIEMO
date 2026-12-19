/** Prefix offsets and binary search keep scroll work independent of the list length. */
export function rowOffsets(keys: string[], measured: ReadonlyMap<string, number>, estimate: number) {
  const offsets = new Array<number>(keys.length + 1); offsets[0] = 0;
  for (let i = 0; i < keys.length; i++) offsets[i + 1] = offsets[i] + (measured.get(keys[i]) ?? estimate);
  return offsets;
}
export function visibleRows(offsets: number[], top: number, height: number, overscan = 6) {
  const count = offsets.length - 1;
  if (!count) return { start: 0, end: 0 };
  function rowAt(value: number) {
    let low = 0, high = count;
    while (low < high) { const mid = (low + high) >>> 1; if (offsets[mid + 1] <= value) low = mid + 1; else high = mid; }
    return Math.min(count - 1, low);
  }
  return { start: Math.max(0, rowAt(Math.max(0, top)) - overscan), end: Math.min(count, rowAt(Math.max(0, top + height)) + 1 + overscan) };
}
