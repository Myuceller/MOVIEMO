import { achievementCatalogVersion } from "./achievements";
import { getAchievementCacheEntry } from "./achievement-cache-store";

export { invalidateAchievements, rememberAchievements } from "./achievement-cache-store";

export const ACHIEVEMENT_CACHE_MS = 30_000;

export function readAchievementCache(userId: string, now = Date.now()) {
  const entry = getAchievementCacheEntry(userId);
  if (!entry || entry.data.catalogVersion !== achievementCatalogVersion || now - entry.savedAt > 5 * 60_000) return null;
  return { data: entry.data, fresh: now - entry.savedAt < ACHIEVEMENT_CACHE_MS };
}
