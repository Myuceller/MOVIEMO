import type {
  ArchiveLog as FilmLog,
  ArchiveResponse,
  Movie,
  PersonalArchive,
  RecordResponse,
  WatchlistResponse,
} from "@moviemo/types";
import { isSameLog, toArchiveMovie } from "./model";

type ArchiveRequest = <T>(path: string, token: string, options: {
  signal: AbortSignal;
  method?: "PUT";
  body?: unknown;
}) => Promise<T>;

interface ArchiveState {
  archive: PersonalArchive;
  revision: number | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
}

function upsertById<T extends { id: string }>(items: T[], updated: T) {
  if (!items.some(item => item.id === updated.id)) return [...items, updated];
  return items.map(item => item.id === updated.id ? updated : item);
}

function applyRecord(archive: PersonalArchive, { movie, log }: RecordResponse): PersonalArchive {
  return {
    logs: upsertById(archive.logs, log),
    watchlist: archive.watchlist.filter(id => id !== movie.id),
    catalog: upsertById(archive.catalog, movie),
  };
}

function applyWatchlist(archive: PersonalArchive, result: WatchlistResponse): PersonalArchive {
  const { movieId, saved, movie, removedMovie } = result;
  let { catalog, watchlist } = archive;
  if (removedMovie) catalog = catalog.filter(item => item.id !== movieId);
  else if (movie) catalog = upsertById(catalog, movie);
  if (saved && !watchlist.includes(movieId)) watchlist = [...watchlist, movieId];
  if (!saved) watchlist = watchlist.filter(id => id !== movieId);
  return { ...archive, catalog, watchlist };
}

function failureMessage(error: unknown, fallback: string) {
  if (error instanceof Error && "status" in error && error.message) return error.message;
  return fallback;
}

// 계정마다 저장소를 새로 만든다. 이 저장소에는 다른 계정의 토큰을 전달하지 않는다.
export function createArchiveStore(request: ArchiveRequest, initialToken?: string) {
  let token = initialToken;
  let state: ArchiveState = {
    archive: { logs: [], catalog: [], watchlist: [] },
    revision: null,
    loading: Boolean(initialToken),
    saving: false,
    error: null,
  };
  let pendingRead: AbortController | undefined;
  let pendingWrite: AbortController | undefined;
  const listeners = new Set<() => void>();

  function update(changes: Partial<ArchiveState>) {
    state = { ...state, ...changes };
    for (const listener of listeners) listener();
  }

  async function refresh() {
    if (!token || pendingWrite) return;
    pendingRead?.abort();
    const controller = new AbortController();
    pendingRead = controller;
    update({ loading: true, error: null });
    try {
      const result = await request<ArchiveResponse>("/api/archive", token, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!Number.isSafeInteger(result.revision) || !Array.isArray(result.archive?.logs)
        || !Array.isArray(result.archive?.catalog) || !Array.isArray(result.archive?.watchlist)) {
        throw new Error("Invalid archive");
      }
      if (state.revision === null || result.revision >= state.revision) {
        update({ archive: result.archive, revision: result.revision });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        update({ error: failureMessage(error, "기록을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.") });
      }
    } finally {
      if (pendingRead === controller) {
        pendingRead = undefined;
        update({ loading: false });
      }
    }
  }

  async function write(path: string, body: object) {
    if (!token || state.revision === null || pendingWrite) return false;
    pendingRead?.abort();
    pendingRead = undefined;
    const controller = new AbortController();
    pendingWrite = controller;
    update({ loading: false, saving: true, error: null });
    const expectedRevision = state.revision;
    try {
      const response = await request<RecordResponse | WatchlistResponse>(path, token, {
        signal: controller.signal,
        method: "PUT",
        body: { ...body, revision: expectedRevision },
      });
      if (controller.signal.aborted) return false;
      if (response.revision !== expectedRevision + 1) throw new Error("Unexpected revision");
      const archive = "log" in response
        ? applyRecord(state.archive, response)
        : applyWatchlist(state.archive, response);
      update({ archive, revision: response.revision });
      return true;
    } catch (error) {
      if (controller.signal.aborted) return false;
      // 네트워크가 끊겨도 서버는 저장했을 수 있다. 실패를 성공으로 간주하거나 자동 재전송하지 않는다.
      const message = failureMessage(error, "저장 결과를 확인할 수 없어요. 최신 기록을 불러와 확인해 주세요.");
      update({ error: message });
      return false;
    } finally {
      if (pendingWrite === controller) {
        pendingWrite = undefined;
        update({ saving: false });
      }
    }
  }

  async function saveRecord(movie: Movie, log: FilmLog, original?: FilmLog) {
    // 다른 기기에서 같은 기록을 변경한 뒤 새로고침했더라도 열린 편집기의 초안으로 덮지 않는다.
    const current = state.archive.logs.find(entry => entry.id === log.id);
    if (!isSameLog(original, current)) {
      update({ error: "저장된 내용이 바뀌었어요. 최신 기록을 확인한 뒤 다시 편집해 주세요." });
      return false;
    }
    return write("/api/archive/log", {
      movie: toArchiveMovie(movie, state.archive.catalog),
      log: { ...log, review: log.review.trim() },
    });
  }

  function saveWatchlist(movie: Movie, saved: boolean) {
    const body = saved
      ? { saved, movie: toArchiveMovie(movie, state.archive.catalog) }
      : { saved, movieId: movie.id };
    return write("/api/archive/watchlist", body);
  }

  return {
    getSnapshot: () => state,
    isActive: () => Boolean(token),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setAccessToken(nextToken?: string) {
      token = nextToken;
      void refresh();
    },
    stop() {
      token = undefined;
      pendingRead?.abort();
      pendingWrite?.abort();
      pendingRead = undefined;
      pendingWrite = undefined;
    },
    refresh,
    saveRecord,
    saveWatchlist,
  };
}

export type ArchiveStore = ReturnType<typeof createArchiveStore>;
