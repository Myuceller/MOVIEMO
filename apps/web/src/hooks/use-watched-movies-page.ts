"use client";

import { useEffect, useState } from "react";
import { requestArchiveResource } from "@/lib/api/archive";
import type { WatchedMoviesPage } from "@/types/watched-page";

interface WatchedPageOptions {
  userId?: string | null;
  query: string;
  page: number;
  enabled: boolean;
  revision?: number | null;
}

type WatchedPageLoad = { key: string } & (
  | { result: WatchedMoviesPage; error: null }
  | { result: null; error: string }
);

export function useWatchedMoviesPage({ userId, query, page, enabled, revision }: WatchedPageOptions) {
  const [load, setLoad] = useState<WatchedPageLoad | null>(null);
  const [attempt, setAttempt] = useState(0);
  const searchTerm = query.trim();
  const key = JSON.stringify([userId, searchTerm, page, revision, attempt]);

  useEffect(() => {
    if (!enabled || !userId) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page) });
    if (searchTerm) params.set("q", searchTerm);
    async function fetchPage(accountId: string) {
      try {
        const result = await requestArchiveResource<WatchedMoviesPage>(
          `/api/archive/watched?${params}`, accountId, controller.signal,
        );
        if (!controller.signal.aborted) setLoad({ key, result, error: null });
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoad({ key, result: null, error: error instanceof Error ? error.message : "본 영화 목록을 불러오지 못했어요." });
        }
      }
    }
    // Coalesce typing on the first search page. Paging through results starts immediately.
    const timer = setTimeout(() => { void fetchPage(userId); }, searchTerm && page === 1 ? 180 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, userId, searchTerm, page, key]);

  const current = enabled && load?.key === key ? load : null;
  return {
    result: current?.result ?? null,
    error: current?.error ?? null,
    retry: () => setAttempt(previous => previous + 1),
  };
}
