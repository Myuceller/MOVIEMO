import { useEffect, useState } from "react";
import type { ArchiveMovie } from "@moviemo/types";
import { ApiError, requestJson } from "../native-api";
import type { ArchiveOverview } from "./overview";

interface Page {
  movies: ArchiveMovie[];
  totalResults: number;
  page: number;
}

interface PageOptions {
  origin: string;
  overview?: ArchiveOverview;
  token?: string;
  page: number;
  term: string;
  requireFullArchive: () => void;
}

export function useWatchedPage({ origin, overview, token, page, term, requireFullArchive }: PageOptions) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ key: string; page: Page | null }>();
  const query = term.trim();
  const useFirstPage = page === 1 && !query;
  const key = overview ? JSON.stringify([origin, overview.revision, page, query, attempt]) : undefined;
  useEffect(() => {
    if (!token || !key || useFirstPage) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ page: String(page) });
      if (query) params.set("q", query);
      try {
        const result = await requestJson<Page>(origin, "/api/archive/watched?" + params, token, { signal });
        if (!signal.aborted) setResponse({ key, page: result });
      } catch (error) {
        if (signal.aborted) return;
        setResponse({ key, page: null });
        if (error instanceof ApiError && error.status === 404) requireFullArchive();
      }
    }, query && page === 1 ? 180 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, useFirstPage, origin, token, page, query, requireFullArchive]);

  function currentPage() {
    if (useFirstPage && overview) {
      return { movies: overview.firstWatchedMovies, totalResults: overview.watchedRatings.length, page: 1 };
    }
    if (key && response?.key === key) return response.page;
  }
  return { result: currentPage(), retry: () => setAttempt(current => current + 1) };
}
