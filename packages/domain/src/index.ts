import type { Tier } from "@moviemo/types";
export { personalTiers, type Tier } from "@moviemo/types";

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

export * from "./achievements";

export * from "./avatar-ornaments";

export * from "./group-poll";

export * from "./group-watchers";

export * from "./film-log";
export * from "./tmdb-genres";
export * from "./personal-archive";
