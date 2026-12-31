"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { FilmLog, SceneState } from "@/lib/scene-model";
import { isSameLog } from "@moviemo/domain/film-log";
import { applyRecord, applyRecordDeletion, fromPersonalArchive, toPersonalArchive } from "@/lib/personal-archive";
import {
  ArchiveRequestError, requestArchive, requestArchiveResource,
  requestRecord, requestRecordDeletion, requestWatchlist,
} from "@/lib/api/archive";
import { mergeArchiveMovie, mergeMovieCatalog, type ArchiveMovie } from "@/lib/archive-movies";
import { subscribeToLocation } from "@/lib/group-navigation";
import { getWorkspaceArchiveMode } from "@/lib/workspace-archive";

import type { TasteCardFilmTitle } from "@/lib/taste-card-details";
import type { DiscoveryOverview } from "@/types/discovery";
import type { ArchiveResponse } from "@/types/archive";

type ArchiveSession = {
  key: string;
  controller: AbortController;
  discoveryRequested?: boolean;
  fullRequest?: Promise<SceneState | null>;
  summaryWrite?: Promise<void>;
};
type Snapshot = { state: SceneState; revision: number; key: string };
export function useCloudArchive(user: User) {
  const [attempt, setAttempt] = useState(0);
  const userId = user.id;
  const key = `${userId}:${attempt}`;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [discovery, setDiscovery] = useState<{ key: string; overview: DiscoveryOverview } | null>(null);
  const overview = discovery?.key === key && snapshot?.key !== key ? discovery.overview : undefined;
  const currentSnapshotRef = useRef<Snapshot | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string; conflict?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const isWriteInFlightRef = useRef(false);
  const pendingRequestControllersRef = useRef(new Set<AbortController>());
  const sessionRef = useRef<ArchiveSession | null>(null);
  const needsFullArchive = useRef(false);

  const loadFullArchive = useCallback(async (): Promise<SceneState | null> => {
    const session = sessionRef.current;
    if (!session || session.key !== key || session.controller.signal.aborted) return null;
    // 찜 또는 기록을 저장하는 도중 다른 탭을 열어도 저장 전의 전체 응답이 뒤늦게 반영되지 않게 한다.
    if (session.summaryWrite) {
      await session.summaryWrite.catch(() => undefined);
      if (session.controller.signal.aborted) return null;
    }
    const snapshot = currentSnapshotRef.current;
    if (snapshot?.key === key) return snapshot.state;
    if (session.fullRequest) return session.fullRequest;

    needsFullArchive.current = true;
    const { signal } = session.controller;
    session.fullRequest = requestArchive(userId, signal)
      .then(result => {
        if (signal.aborted) return null;
        const next = { key, revision: result.revision, state: fromPersonalArchive(userId, result.archive) };
        currentSnapshotRef.current = next;
        setSnapshot(next);
        setDiscovery(null);
        setFailure(null);
        return next.state;
      })
      .catch((error: unknown) => {
        if (!signal.aborted) {
          setFailure(previous => ({
            key,
            conflict: previous?.key === key && previous.conflict,
            message: error instanceof Error ? error.message : "개인 기록을 불러오지 못했습니다.",
          }));
        }
        return null;
      })
      .finally(() => { session.fullRequest = undefined; });
    return session.fullRequest;
  }, [userId, key]);

  async function loadMovieHistory(movieId: string, signal: AbortSignal) {
    function canReuseFullArchive() {
      return !!sessionRef.current?.fullRequest || currentSnapshotRef.current?.key === key;
    }
    if (!overview || canReuseFullArchive()) return loadFullArchive();
    const path = `/api/archive/log?movieId=${encodeURIComponent(movieId)}`;
    const result = await requestArchiveResource<ArchiveResponse>(path, userId, signal);
    if (signal.aborted) return null;
    // 다른 기기가 수정한 회차를 이전 요약의 버전으로 편집하지 않는다.
    if (result.revision !== overview.revision || canReuseFullArchive()) return loadFullArchive();
    return {
      revision: result.revision,
      catalog: result.archive.catalog,
      logs: result.archive.logs.map(log => ({ ...log, userId })),
    };
  }

  const refreshDiscovery = useCallback(async (signal: AbortSignal) => {
    const overview = await requestArchiveResource<DiscoveryOverview>("/api/archive/discovery", userId, signal);
    if (signal.aborted || sessionRef.current?.key !== key || currentSnapshotRef.current?.key === key) return;
    setDiscovery(previous => previous?.key === key && previous.overview.revision > overview.revision
      ? previous
      : { key, overview });
    // 늦게 도착한 요약이 컬렉션 등에서 시작한 전체 조회의 오류를 덮지 않게 한다.
    if (!needsFullArchive.current) setFailure(null);
  }, [userId, key]);

  const loadDiscoveryOverview = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.key !== key || session.discoveryRequested || session.controller.signal.aborted) return;
    if (currentSnapshotRef.current?.key === key || session.fullRequest) return;
    session.discoveryRequested = true;
    const { signal } = session.controller;
    void refreshDiscovery(signal).catch((error: unknown) => {
      session.discoveryRequested = false;
      if (!signal.aborted && !needsFullArchive.current) {
        setFailure({ key, message: error instanceof Error ? error.message : "개인 기록 요약을 불러오지 못했습니다." });
      }
    });
  }, [key, refreshDiscovery]);

  const loadRemainingTopFilms = useCallback(async (revision: number, signal: AbortSignal) => {
    try {
      const result = await requestArchiveResource<{ films: TasteCardFilmTitle[] }>(
        `/api/archive/discovery/top-films?revision=${revision}`, userId, signal,
      );
      return result.films;
    } catch (error) {
      // Another session changed the ratings. Replace the whole summary before showing more titles.
      if (!signal.aborted && error instanceof ArchiveRequestError && error.status === 409) {
        await refreshDiscovery(signal);
      }
      throw error;
    }
  }, [userId, refreshDiscovery]);

  useEffect(() => {
    const controller = new AbortController();
    sessionRef.current = { key, controller };
    function loadForLocation(isRetry = false) {
      const mode = getWorkspaceArchiveMode(new URL(window.location.href));
      if (mode === "none" && !isRetry) return;
      if (mode === "full" || needsFullArchive.current) {
        void loadFullArchive();
      } else {
        loadDiscoveryOverview();
      }
    }
    loadForLocation(attempt > 0);
    const unsubscribe = subscribeToLocation(() => loadForLocation());
    const pending = pendingRequestControllersRef.current;
    return () => {
      unsubscribe();
      controller.abort();
      pending.forEach(request => request.abort());
    };
  }, [key, attempt, loadFullArchive, loadDiscoveryOverview]);

  async function applyArchiveChange(
    change: (previous: Snapshot, signal: AbortSignal) => Promise<Snapshot>,
    changeFromOverview?: (previous: DiscoveryOverview, signal: AbortSignal) => Promise<void>,
  ): Promise<boolean> {
    const session = sessionRef.current;
    if (!session || session.key !== key || session.controller.signal.aborted || isWriteInFlightRef.current) {
      return false;
    }
    isWriteInFlightRef.current = true;
    setSaving(true);
    const controller = new AbortController();
    pendingRequestControllersRef.current.add(controller);
    try {
      // 요약만 있을 때는 버전을 검증하는 단건 변경만 허용한다. 부분 기록은 전체 저장에 사용하지 않는다.
      if (overview && changeFromOverview && !session.fullRequest && currentSnapshotRef.current?.key !== key) {
        session.summaryWrite = changeFromOverview(overview, controller.signal);
        await session.summaryWrite;
        if (controller.signal.aborted) return false;
      } else {
        await loadFullArchive();
        const previous = currentSnapshotRef.current;
        if (controller.signal.aborted || previous?.key !== key) return false;
        if (overview && changeFromOverview && previous.revision !== overview.revision) {
          throw new ArchiveRequestError(409, "다른 곳에서 기록이 변경됐어요. 최신 기록을 확인해 주세요.");
        }
        const next = await change(previous, controller.signal);
        if (controller.signal.aborted) return false;
        currentSnapshotRef.current = next;
        setSnapshot(next);
      }
      setFailure(null);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        setFailure(previous => ({
          key,
          // 최신본 조회가 실패해도 이전 버전으로 다시 저장하지 않도록 재시도 경로를 유지한다.
          conflict: (error instanceof ArchiveRequestError && error.status === 409)
            || (previous?.key === key && previous.conflict),
          message:
            error instanceof Error ? error.message : "저장하지 못했습니다. 다시 시도해 주세요.",
        }));
      }
      return false;
    } finally {
      session.summaryWrite = undefined;
      isWriteInFlightRef.current = false;
      pendingRequestControllersRef.current.delete(controller);
      if (!controller.signal.aborted) {
        setSaving(false);
      }
    }
  }

  async function refreshAfterConflict(): Promise<SceneState | null> {
    // 일반 reload는 편집창까지 해제한다. 같은 세션에서 서버가 관리하는 데이터만 교체한다.
    const refreshed = await applyArchiveChange(async (previous, signal) => {
      // 요약에서 시작했다면 applyArchiveChange가 방금 전체 기록을 읽었다.
      if (overview) return previous;
      const { archive, revision } = await requestArchive(userId, signal);
      const { logs, catalog, watchlist } = fromPersonalArchive(userId, archive);
      return { key, revision, state: { ...previous.state, logs, catalog, watchlist } };
    });
    if (!refreshed || currentSnapshotRef.current?.key !== key) return null;
    return currentSnapshotRef.current.state;
  }

  async function update(transformState: (state: SceneState) => SceneState): Promise<boolean> {
    return applyArchiveChange(async (previous, signal) => {
      const state = transformState(previous.state);
      if (state.userId !== userId) {
        throw new Error("로그인한 계정은 변경할 수 없습니다.");
      }
      // Calendar cover selection and other local view state must not upload the whole library.
      if (
        state.logs === previous.state.logs &&
        state.watchlist === previous.state.watchlist &&
        state.catalog === previous.state.catalog
      ) {
        return { ...previous, state };
      }
      const result = await requestArchive(userId, signal, {
        archive: toPersonalArchive(state),
        revision: previous.revision,
      });
      return { state: fromPersonalArchive(userId, result.archive), revision: result.revision, key };
    });
  }
  function assertRecordVersion(entry: FilmLog, revision: number, historyRevision?: number) {
    if (entry.userId !== userId) {
      throw new Error("로그인한 계정은 변경할 수 없습니다.");
    }
    // 편집 도중 전체 조회가 끝나도 이전 초안에 새 버전을 붙이지 않는다.
    if (historyRevision !== undefined && revision !== historyRevision) {
      throw new ArchiveRequestError(409, "다른 곳에서 기록이 변경됐어요. 최신 기록을 확인해 주세요.");
    }
  }

  async function refreshAfterRecordChange(signal: AbortSignal) {
    if (signal.aborted) return;
    // 변경에 성공한 뒤 요약 조회만 실패하면 읽기만 재시도한다.
    try {
      await refreshDiscovery(signal);
    } catch {
      if (!signal.aborted) setAttempt(value => value + 1);
    }
  }

  async function deleteRecord(entry: FilmLog, historyRevision?: number) {
    function removeViewing(revision: number, signal: AbortSignal) {
      assertRecordVersion(entry, revision, historyRevision);
      return requestRecordDeletion(userId, signal, {
        logId: entry.id, movieId: entry.movieId, revision,
      });
    }
    return applyArchiveChange(async (previous, signal) => {
      const current = previous.state.logs.find(log => log.userId === userId && log.id === entry.id);
      if (!isSameLog(entry, current)) {
        throw new ArchiveRequestError(409, "다른 곳에서 기록이 변경됐어요. 최신 기록을 확인해 주세요.");
      }
      const result = await removeViewing(previous.revision, signal);
      return { state: applyRecordDeletion(previous.state, result), revision: result.revision, key };
    }, async (previous, signal) => {
      await removeViewing(previous.revision, signal);
      await refreshAfterRecordChange(signal);
    });
  }

  async function saveRecord(movie: ArchiveMovie, entry: FilmLog, historyRevision?: number): Promise<boolean> {
    function writeRecord(revision: number, signal: AbortSignal, storedMovie?: ArchiveMovie) {
      assertRecordVersion(entry, revision, historyRevision);
      const { userId: owner, ...log } = entry;
      void owner;
      return requestRecord(userId, signal, {
        movie: mergeArchiveMovie(storedMovie, movie),
        log,
        revision,
      });
    }
    return applyArchiveChange(async (previous, signal) => {
      const storedMovie = previous.state.catalog?.find(item => item.id === movie.id);
      const result = await writeRecord(previous.revision, signal, storedMovie);
      return { state: applyRecord(previous.state, result), revision: result.revision, key };
    }, async (previous, signal) => {
      await writeRecord(previous.revision, signal);
      await refreshAfterRecordChange(signal);
    });
  }
  async function saveWatchlist(movie: ArchiveMovie, saved: boolean): Promise<boolean> {
    function writeWatchlist(revision: number, signal: AbortSignal, storedMovie?: ArchiveMovie) {
      return requestWatchlist(
        userId,
        signal,
        saved
          ? { saved: true, movie: mergeArchiveMovie(storedMovie, movie), revision }
          : { saved: false, movieId: movie.id, revision },
      );
    }
    return applyArchiveChange(async (previous, signal) => {
      const storedMovie = previous.state.catalog?.find(item => item.id === movie.id);
      const result = await writeWatchlist(previous.revision, signal, storedMovie);
      const state = previous.state;
      const watchlist = state.watchlist.filter(
        (item) => item.userId !== userId || item.movieId !== result.movieId,
      );
      // Preserve existing order when the requested saved state is already true.
      const alreadySaved = state.watchlist.some(
        (item) => item.userId === userId && item.movieId === result.movieId,
      );
      let nextCatalog = state.catalog;
      if (result.removedMovie) {
        nextCatalog = state.catalog?.filter((movie) => movie.id !== result.movieId);
      } else if (result.movie) {
        nextCatalog = mergeMovieCatalog(state.catalog ?? [], [result.movie]);
      }
      let nextWatchlist = watchlist;
      if (result.saved) {
        nextWatchlist = alreadySaved
          ? state.watchlist
          : [...watchlist, { userId, movieId: result.movieId }];
      }
      return {
        key,
        revision: result.revision,
        state: {
          ...state,
          catalog: nextCatalog,
          watchlist: nextWatchlist,
        },
      };
    }, async (previous, signal) => {
      const result = await writeWatchlist(previous.revision, signal);
      if (signal.aborted) return;
      const ids = new Set(previous.watchlistIds);
      if (result.saved) ids.add(result.movieId);
      else ids.delete(result.movieId);
      const updated = { ...previous, revision: result.revision, watchlistIds: [...ids] };
      setDiscovery(current => current?.key === key && current.overview.revision <= result.revision
        ? { key, overview: updated }
        : current);
    });
  }
  return {
    state: snapshot?.key === key ? snapshot.state : null,
    overview,
    loadMovieHistory,
    loadDiscoveryOverview,
    loadFullArchive,
    loadRemainingTopFilms,
    update,
    saveRecord,
    deleteRecord,
    saveWatchlist,
    saving,
    error: failure?.key === key ? failure.message : null,
    refreshAfterConflict: failure?.key === key && failure.conflict ? refreshAfterConflict : undefined,
    reload: () => {
      if (!isWriteInFlightRef.current) {
        setAttempt((value) => value + 1);
      }
    },
  };
}
