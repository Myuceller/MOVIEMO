import { defineMessage } from "@moviemo/i18n";
import type {
  ArchiveLog as FilmLog,
  ArchiveMovie,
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

export interface DeviceArchive {
  read(): Promise<ArchiveResponse>;
  write(next: ArchiveResponse): Promise<void>;
}

type ArchiveBackend =
  | { kind: "device"; storage: DeviceArchive }
  | { kind: "cloud"; token: string };

type RecordChange = Omit<RecordResponse, "revision">;
type ArchiveChange =
  | RecordChange
  | { saved: true; movie: ArchiveMovie }
  | { saved: false; movieId: string };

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

function applyRecord(archive: PersonalArchive, { movie, log }: RecordChange): PersonalArchive {
  return {
    logs: upsertById(archive.logs, log),
    watchlist: archive.watchlist.filter(id => id !== movie.id),
    catalog: upsertById(archive.catalog, movie),
  };
}

function applyWatchlist(
  archive: PersonalArchive,
  result: Omit<WatchlistResponse, "revision">,
): PersonalArchive {
  const { movieId, saved, movie, removedMovie } = result;
  let { catalog, watchlist } = archive;
  if (removedMovie) catalog = catalog.filter(item => item.id !== movieId);
  else if (movie) catalog = upsertById(catalog, movie);
  if (saved && !watchlist.includes(movieId)) watchlist = [...watchlist, movieId];
  if (!saved) watchlist = watchlist.filter(id => id !== movieId);
  return { ...archive, catalog, watchlist };
}

function applyDeviceChange(archive: PersonalArchive, change: ArchiveChange): PersonalArchive {
  if ("log" in change) {
    const log = { ...change.log, createdAt: new Date(change.log.createdAt).toISOString() };
    return applyRecord(archive, { movie: change.movie, log });
  }
  if (change.saved) {
    return applyWatchlist(archive, { ...change, movieId: change.movie.id, removedMovie: false });
  }
  // 찜으로만 보관하던 영화는 찜을 해제할 때 함께 제거한다.
  const removedMovie = archive.watchlist.includes(change.movieId)
    && !archive.logs.some(log => log.movieId === change.movieId);
  return applyWatchlist(archive, { ...change, removedMovie });
}

function deviceFailureMessage(error: unknown, fallback: string) {
  if (!error || typeof error !== "object" || !("code" in error)) return fallback;
  if (error.code === "device_archive_conflict") {
    return defineMessage("다른 작업으로 기록이 바뀌었어요. 새로고침한 뒤 확인해 주세요.");
  }
  if (error.code === "device_backup_pending") {
    return defineMessage("백업 중인 기기 기록이에요. 같은 계정으로 연결해 백업을 마쳐 주세요.");
  }
  return fallback;
}

function cloudFailureMessage(error: unknown, fallback: string) {
  if (error instanceof Error && "status" in error && error.message) return error.message;
  return fallback;
}

// 기기 기록은 토큰 갱신으로 업로드하지 않는다. 계정을 연결하면 별도 저장소를 만든다.
export function createArchiveStore(
  request: ArchiveRequest,
  initialToken?: string,
  device?: DeviceArchive,
) {
  function selectBackend(token?: string): ArchiveBackend | undefined {
    if (device) return { kind: "device", storage: device };
    if (token) return { kind: "cloud", token };
  }

  let backend = selectBackend(initialToken);
  let state: ArchiveState = {
    archive: { logs: [], catalog: [], watchlist: [] },
    revision: null,
    loading: Boolean(backend),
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
    const source = backend;
    if (!source || pendingWrite) return;
    pendingRead?.abort();
    const controller = new AbortController();
    pendingRead = controller;
    update({ loading: true, error: null });
    try {
      const result = source.kind === "device"
        ? await source.storage.read()
        : await request<ArchiveResponse>("/api/archive", source.token, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!Number.isSafeInteger(result.revision) || result.revision < 0 || !Array.isArray(result.archive?.logs)
        || !Array.isArray(result.archive?.catalog) || !Array.isArray(result.archive?.watchlist)) {
        throw new Error("Invalid archive");
      }
      if (state.revision === null || result.revision >= state.revision) {
        update({ archive: result.archive, revision: result.revision });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = source.kind === "device"
          ? deviceFailureMessage(error, defineMessage("기기 기록을 읽지 못했어요. 잠금을 해제한 뒤 다시 시도해 주세요."))
          : cloudFailureMessage(error, defineMessage("기록을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요."));
        update({ error: message });
      }
    } finally {
      if (pendingRead === controller) {
        pendingRead = undefined;
        update({ loading: false });
      }
    }
  }

  async function persistChange(
    target: ArchiveBackend,
    previous: ArchiveResponse,
    change: ArchiveChange,
    signal: AbortSignal,
  ): Promise<ArchiveResponse> {
    const revision = previous.revision + 1;
    if (target.kind === "device") {
      const archive = applyDeviceChange(previous.archive, change);
      await target.storage.write({ archive, revision });
      return { archive, revision };
    }

    const path = "log" in change ? "/api/archive/log" : "/api/archive/watchlist";
    const response = await request<RecordResponse | WatchlistResponse>(path, target.token, {
      signal,
      method: "PUT",
      body: { ...change, revision: previous.revision },
    });
    if (response.revision !== revision) throw new Error("Unexpected revision");
    const archive = "log" in response
      ? applyRecord(previous.archive, response)
      : applyWatchlist(previous.archive, response);
    return { archive, revision };
  }

  async function write(change: ArchiveChange) {
    const target = backend;
    const { archive, revision } = state;
    if (!target || revision === null || pendingWrite) return false;
    pendingRead?.abort();
    pendingRead = undefined;
    const controller = new AbortController();
    pendingWrite = controller;
    update({ loading: false, saving: true, error: null });
    try {
      const saved = await persistChange(target, { archive, revision }, change, controller.signal);
      if (controller.signal.aborted) return false;
      update(saved);
      return true;
    } catch (error) {
      if (controller.signal.aborted) return false;
      // 네트워크가 끊겨도 서버는 저장했을 수 있다. 실패를 성공으로 간주하거나 자동 재전송하지 않는다.
      const message = target.kind === "device"
        ? deviceFailureMessage(error, defineMessage("기기에 저장하지 못했어요. 저장 공간과 잠금 상태를 확인해 주세요."))
        : cloudFailureMessage(error, defineMessage("저장 결과를 확인할 수 없어요. 최신 기록을 불러와 확인해 주세요."));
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
    if (!backend) return false;
    // 다른 기기에서 같은 기록을 변경한 뒤 새로고침했더라도 열린 편집기의 초안으로 덮지 않는다.
    const current = state.archive.logs.find(entry => entry.id === log.id);
    if (!isSameLog(original, current)) {
      update({ error: defineMessage("저장된 내용이 바뀌었어요. 최신 기록을 확인한 뒤 다시 편집해 주세요.") });
      return false;
    }
    if (log.movieId !== movie.id || (current && current.movieId !== movie.id)) {
      update({ error: defineMessage("기록과 영화 정보가 일치하지 않아요. 다시 확인해 주세요.") });
      return false;
    }
    return write({
      movie: toArchiveMovie(movie, state.archive.catalog),
      log: { ...log, review: log.review.trim() },
    });
  }

  function saveWatchlist(movie: Movie, saved: boolean) {
    if (saved) return write({ saved, movie: toArchiveMovie(movie, state.archive.catalog) });
    return write({ saved, movieId: movie.id });
  }

  function stop() {
    backend = undefined;
    pendingRead?.abort();
    pendingWrite?.abort();
    pendingRead = undefined;
    pendingWrite = undefined;
    state = { ...state, loading: false, saving: false };
  }

  return {
    getSnapshot: () => state,
    isActive: () => Boolean(backend),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setAccessToken(nextToken?: string) {
      backend = selectBackend(nextToken);
      if (!backend) return stop();
      void refresh();
    },
    stop,
    refresh,
    saveRecord,
    saveWatchlist,
  };
}

export type ArchiveStore = ReturnType<typeof createArchiveStore>;
