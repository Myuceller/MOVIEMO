import "server-only";
import type { DatabasePool } from "@/server/db/pool";
import type { DiscoveryOverview } from "@/types/discovery";

// 요약에는 계정별 영화 목록이 포함된다. 인스턴스마다 보관하는 결과의 총 바이트를 제한한다.
const MAX_CACHE_BYTES = 4 * 1024 * 1024;

interface CachedOverview {
  day: string;
  revision: number;
  updatedAt: string;
  json: Buffer;
}

class DiscoveryCache {
  private readonly entries = new Map<string, CachedOverview>();
  private sizeBytes = 0;

  get(userId: string, day: string) {
    const entry = this.entries.get(userId);
    if (!entry) return;
    if (entry.day !== day) {
      this.delete(userId);
      return;
    }
    // 가장 오래 사용하지 않은 요약부터 정리한다.
    this.entries.delete(userId);
    this.entries.set(userId, entry);
    return entry;
  }

  delete(userId: string) {
    const entry = this.entries.get(userId);
    if (entry) {
      this.entries.delete(userId);
      this.sizeBytes -= entry.json.length;
    }
  }

  save(userId: string, day: string, updatedAt: string, overview: DiscoveryOverview) {
    this.delete(userId);
    const json = Buffer.from(JSON.stringify(overview));
    if (json.length > MAX_CACHE_BYTES) return;
    for (const oldestUserId of this.entries.keys()) {
      if (this.sizeBytes + json.length <= MAX_CACHE_BYTES) break;
      this.delete(oldestUserId);
    }
    this.entries.set(userId, { day, revision: overview.revision, updatedAt, json });
    this.sizeBytes += json.length;
  }
}

const caches = new WeakMap<DatabasePool, DiscoveryCache>();

export function getDiscoveryCache(pool: DatabasePool) {
  let cache = caches.get(pool);
  if (!cache) {
    cache = new DiscoveryCache();
    caches.set(pool, cache);
  }
  return cache;
}
