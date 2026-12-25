import { validViewingDate } from "./model";

interface CoverStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export type CalendarCovers = Record<string, string>;
const coverKey = "calendar-covers-v1";

// createArchiveStorage가 이 값을 해시해 별도 디렉터리와 암호화 키를 만든다.
// 기기 관람 기록은 로그인 설정을 불러올 수 없을 때도 같은 범위에서 읽는다.
export function calendarCoverScope(origin: string, userId: string | null, project?: string) {
  return JSON.stringify([coverKey, origin, userId, userId ? project : null]);
}

export function dayCover<Entry extends { id: string }>(newestFirst: Entry[], selectedId?: string) {
  return newestFirst.find(entry => entry.id === selectedId) ?? newestFirst[0];
}

function isValidChoice(day: string, logId: unknown) {
  return day !== "" && validViewingDate(day, "9999-12-31")
    && typeof logId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(logId);
}

async function readCovers(storage: CoverStorage): Promise<CalendarCovers> {
  const raw = await storage.getItem(coverKey);
  if (raw === null) return {};
  const saved: unknown = JSON.parse(raw);
  if (!saved || typeof saved !== "object" || Array.isArray(saved)
      || Object.entries(saved).some(([day, id]) => !isValidChoice(day, id))) {
    throw new Error("저장된 대표 포스터를 확인할 수 없어요.");
  }
  return saved as CalendarCovers;
}

export function createCalendarCoverStore(openStorage: (scope: string) => Promise<CoverStorage>) {
  // 탭을 나간 뒤에도 이전 저장이 끝나야 다음 화면이 최신 선택을 읽을 수 있다.
  let pending = Promise.resolve();
  function serialize(operation: () => Promise<CalendarCovers>) {
    const result = pending.then(operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  function load(scope: string) {
    return serialize(async () => readCovers(await openStorage(scope)));
  }

  function select(scope: string, day: string, logId: string) {
    return serialize(async () => {
      if (!isValidChoice(day, logId)) throw new Error("관람 날짜와 기록을 확인해 주세요.");
      const storage = await openStorage(scope);
      const previous = await readCovers(storage);
      const next = { ...previous, [day]: logId };
      await storage.setItem(coverKey, JSON.stringify(next));
      return next;
    });
  }

  return { load, select };
}
