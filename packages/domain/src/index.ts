export const personalTiers = ["S", "A", "B", "C", "D", "E", "F"] as const;
export type Tier = (typeof personalTiers)[number];

// E와 F는 사용자가 직접 지정할 때만 사용합니다.
export function ratingToTier(rating: number | null): Tier {
  if (rating !== null && rating >= 4.5) {
    return "S";
  }
  if (rating !== null && rating >= 4) {
    return "A";
  }
  if (rating !== null && rating >= 3) {
    return "B";
  }
  if (rating !== null && rating >= 2) {
    return "C";
  }
  return "D";
}
