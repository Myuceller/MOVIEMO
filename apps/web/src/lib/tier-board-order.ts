import type { TierListItem } from "@/types/tier-list";

/** Move a movie before the target index among a tier's other movies. */
export function moveTierMovie(
  items: TierListItem[],
  movieId: string,
  targetRankId: string | null,
  targetIndex: number,
): TierListItem[] {
  const movingItem = items.find((item) => item.movie.id === movieId);
  if (!movingItem) return items;
  const remainingItems = items.filter((item) => item.movie.id !== movieId);
  const targetPositions = remainingItems.flatMap((item, index) => item.rankId === targetRankId ? [index] : []);
  const safeIndex = Math.max(0, Math.min(Math.trunc(targetIndex), targetPositions.length));
  const insertionIndex = safeIndex < targetPositions.length
    ? targetPositions[safeIndex]
    : targetPositions.length ? targetPositions[targetPositions.length - 1] + 1 : remainingItems.length;
  return [
    ...remainingItems.slice(0, insertionIndex),
    { ...movingItem, rankId: targetRankId },
    ...remainingItems.slice(insertionIndex),
  ];
}
