"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { FilmLog, SceneState } from "@/lib/scene-model";
import { applyRecord, fromPersonalArchive, toPersonalArchive } from "@/lib/personal-archive";
import { ArchiveRequestError, requestArchive, requestArchiveResource, requestRecord, requestWatchlist } from "@/lib/api/archive";
import { mergeArchiveMovie, mergeMovieCatalog, type ArchiveMovie } from "@/lib/archive-movies";
import { subscribeToLocation } from "@/lib/group-navigation";
import { getWorkspaceArchiveMode } from "@/lib/workspace-archive";

import type { TasteCardFilmTitle } from "@/lib/taste-card-details";
import type { DiscoveryOverview } from "@/types/discovery";

type ArchiveSession = {
  key: string;
  controller: AbortController;
  discoveryRequested?: boolean;
  fullRequest?: Promise<SceneState | null>;
};
type Snapshot = { state: SceneState; revision: number; key: string };
export function useCloudArchive(user: User) {
  const [attempt, setAttempt] = useState(0);
  const userId = user.id;
  const key = `${userId}:${attempt}`;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [discovery, setDiscovery] = useState<{ key: string; overview: DiscoveryOverview } | null>(null);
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
        if (!signal.aborted) setFailure({ key, message: error instanceof Error ? error.message : "개인 기록을 불러오지 못했습니다." });
        return null;
      })
      .finally(() => { session.fullRequest = undefined; });
    return session.fullRequest;
  }, [userId, key]);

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
      // A summary is read-only. Mutations always start from the complete, revisioned snapshot.
      await loadFullArchive();
      const previous = currentSnapshotRef.current;
      if (controller.signal.aborted || previous?.key !== key) return false;
      const next = await change(previous, controller.signal);
      if (controller.signal.aborted) {
        return false;
      }
      currentSnapshotRef.current = next;
      setSnapshot(next);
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
  async function saveRecord(movie: ArchiveMovie, entry: FilmLog): Promise<boolean> {
    return applyArchiveChange(async (previous, signal) => {
      if (entry.userId !== userId) {
        throw new Error("로그인한 계정은 변경할 수 없습니다.");
      }
      const { userId: owner, ...log } = entry;
      void owner;
      const storedMovie = previous.state.catalog?.find(item => item.id === movie.id);
      const result = await requestRecord(userId, signal, {
        movie: mergeArchiveMovie(storedMovie, movie),
        log,
        revision: previous.revision,
      });
      return { state: applyRecord(previous.state, result), revision: result.revision, key };
    });
  }
  async function saveWatchlist(movie: ArchiveMovie, saved: boolean): Promise<boolean> {
    return applyArchiveChange(async (previous, signal) => {
      const storedMovie = previous.state.catalog?.find(item => item.id === movie.id);
      const result = await requestWatchlist(
        userId,
        signal,
        saved
          ? { saved: true, movie: mergeArchiveMovie(storedMovie, movie), revision: previous.revision }
          : { saved: false, movieId: movie.id, revision: previous.revision },
      );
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
    });
  }
  return {
    state: snapshot?.key === key ? snapshot.state : null,
    overview: discovery?.key === key && snapshot?.key !== key ? discovery.overview : undefined,
    loadDiscoveryOverview,
    loadFullArchive,
    loadRemainingTopFilms,
    update,
    saveRecord,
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
