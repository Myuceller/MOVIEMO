import type { TierListRank } from "@moviemo/types";
import type { BoardEntry } from "./list-model";

export const tileGap = 6;
export const tileWidth = 64;
export const captionHeight = 34;
export const labelWidth = 58;
export const holdDurationMs = 250;
export const movementThreshold = 7;
const scrollEdge = 55;

export interface TierRow {
  rankId: string | null;
  name: string;
  entries: BoardEntry[];
}

export interface TierTarget {
  rankId: string | null;
  // 드래그 중 출발 칸을 유지하므로 이 칸 앞에 삽입한 다음 출발 칸을 뺀다.
  slot: number;
}

interface TierFrame {
  y: number;
  height: number;
  width: number;
}

export function groupTierRows(ranks: TierListRank[], items: BoardEntry[]): TierRow[] {
  const rows = [...ranks, { id: null, name: "미분류" }].map(({ id, name }) => ({
    rankId: id, name, entries: [] as BoardEntry[],
  }));
  const byRank = new Map(rows.map(row => [row.rankId, row]));
  for (const item of items) byRank.get(item.rankId)?.entries.push(item);
  return rows;
}

// 행은 실제 레이아웃에서 찾고, 칸은 각 포스터의 가운데를 경계로 나눈다.
export function findTierTarget(
  rows: TierRow[], frames: ReadonlyMap<string | null, TierFrame>, x: number, y: number,
): TierTarget | null {
  for (const row of rows) {
    const frame = frames.get(row.rankId);
    if (!frame || y < frame.y || y >= frame.y + frame.height) continue;
    if (x < 0 || x >= frame.width) return null;
    const columnStride = tileWidth + tileGap;
    const lineStride = tileWidth + captionHeight + tileGap;
    const columns = Math.max(1, Math.floor((frame.width - labelWidth - tileGap) / columnStride));
    const line = Math.max(0, Math.floor((y - frame.y - tileGap / 2) / lineStride));
    const slotInLine = Math.round((x - labelWidth - tileGap / 2) / columnStride);
    const slot = line * columns + Math.min(columns, Math.max(0, slotInLine));
    return { rankId: row.rankId, slot: Math.min(row.entries.length, slot) };
  }
  return null;
}

export function moveTierEntry(items: BoardEntry[], moving: BoardEntry, target: TierTarget | null): BoardEntry[] {
  if (!target || !items.includes(moving)) return items;
  const peers = items.filter(item => item.rankId === target.rankId);
  const sourceSlot = peers.indexOf(moving);
  const slot = Math.max(0, Math.min(target.slot, peers.length));
  if (sourceSlot >= 0 && (sourceSlot === slot || sourceSlot + 1 === slot)) return items;
  const insertBefore = peers[slot];
  const insertionIndex = insertBefore
    ? items.indexOf(insertBefore)
    : peers.length ? items.indexOf(peers[peers.length - 1]) + 1 : items.length;
  const next = items.slice();
  next.splice(insertionIndex, 0, { ...moving, rankId: target.rankId });
  next.splice(next.indexOf(moving), 1);
  return next;
}

// 손을 화면 끝에 가까이 댈수록 빨리 이동한다. 한 프레임에 한 행을 건너뛰지 않는다.
export function tierScrollStep(touchY: number, viewportHeight: number) {
  if (touchY < 0 || touchY > viewportHeight) return 0;
  const distance = Math.min(touchY, viewportHeight - touchY);
  if (distance >= scrollEdge) return 0;
  return Math.ceil(12 * (1 - distance / scrollEdge)) * (touchY < scrollEdge ? -1 : 1);
}
