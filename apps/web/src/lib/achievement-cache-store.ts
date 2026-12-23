import type { AchievementCollection } from "./achievements";

// 기록을 저장한 뒤 캐시를 비울 때는 도전과제 목록과 버전 계산이 필요 없다.
const entriesByUserId = new Map<string, { data: AchievementCollection; savedAt: number }>();
const MAX_CACHED_ACCOUNTS = 5;

export function getAchievementCacheEntry(userId: string) {
  return entriesByUserId.get(userId);
}

export function rememberAchievements(userId: string, data: AchievementCollection, now = Date.now()) {
  entriesByUserId.delete(userId);
  entriesByUserId.set(userId, { data, savedAt: now });
  if (entriesByUserId.size > MAX_CACHED_ACCOUNTS) {
    const oldestUserId = entriesByUserId.keys().next().value;
    if (oldestUserId !== undefined) entriesByUserId.delete(oldestUserId);
  }
}

export function invalidateAchievements(userId: string) {
  entriesByUserId.delete(userId);
}
