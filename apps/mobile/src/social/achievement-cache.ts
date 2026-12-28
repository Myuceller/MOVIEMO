import type { AchievementCollection } from "@moviemo/domain";
import type { ArchiveLog } from "@moviemo/types";
import { hasCurrentCatalog } from "./profile-model";

type ArchiveSession = () => Promise<void>;
type Entry = { data: AchievementCollection; savedAt: number };

// refresh는 로그인 세션의 저장소가 소멸하면 함께 해제된다. 인증 토큰은 보관하지 않는다.
const sessions = new WeakMap<ArchiveSession, {
  userId: string;
  logs: readonly ArchiveLog[];
  cache: ReturnType<typeof createCache>;
}>();

export function achievementCacheFor(session: ArchiveSession, userId: string, logs: readonly ArchiveLog[]) {
  const previous = sessions.get(session);
  if (previous?.userId === userId && previous.logs === logs) return previous.cache;
  const cache = createCache();
  sessions.set(session, { userId, logs, cache });
  return cache;
}

function createCache() {
  let entry: Entry | undefined;
  let revision = 0;

  function read(now = Date.now()) {
    if (!entry) return null;
    const age = now - entry.savedAt;
    if (age < 0 || age > 5 * 60_000) return null;
    return { data: entry.data, fresh: age < 30_000 };
  }

  function remember(data: AchievementCollection | null, now = Date.now()) {
    revision++;
    entry = data && hasCurrentCatalog(data) ? { data, savedAt: now } : undefined;
  }

  async function load(request: () => Promise<AchievementCollection>, signal: AbortSignal) {
    if (signal.aborted) return;
    const cached = read();
    if (cached?.fresh) return cached.data;
    const current = ++revision;
    try {
      const data = await request();
      // 장착 성공 또는 새 조회 이후에 도착한 이전 응답은 무시한다.
      if (signal.aborted || current !== revision) return;
      remember(data);
      return data;
    } catch (error) {
      if (!signal.aborted && current === revision) throw error;
    }
  }

  return { read, remember, load };
}
