"use client";

import { useEffect, useState } from "react";
import { useMovies } from "./use-movies";

const SEARCH_DEBOUNCE_MS = 300;

interface MovieSearchOptions {
  enabled?: boolean;
  includePopular?: boolean;
  scope?: "korea";
}

export function useMovieSearch({
  enabled = true,
  includePopular = false,
  scope,
}: MovieSearchOptions = {}) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const normalizedSearchQuery = searchInput.trim();
  const isSearchReady = normalizedSearchQuery === debouncedSearchQuery;

  useEffect(() => {
    if (isSearchReady) return;
    const timer = setTimeout(() => {
      // 페이지를 먼저 바꾸면 이전 검색어의 1페이지를 요청하게 된다.
      setDebouncedSearchQuery(normalizedSearchQuery);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [isSearchReady, normalizedSearchQuery]);

  function restoreSearch(query: string, pageNumber: number) {
    setSearchInput(query);
    setDebouncedSearchQuery(query.trim());
    setPage(pageNumber);
  }

  function resetSearch() {
    setSearchInput("");
    setDebouncedSearchQuery("");
    setPage(1);
  }

  const { result, retry } = useMovies(debouncedSearchQuery, page, {
    enabled: enabled && (includePopular || !!debouncedSearchQuery),
    pendingInput: !isSearchReady,
    scope,
  });
  return {
    searchInput,
    setSearchInput,
    resetSearch,
    restoreSearch,
    debouncedSearchQuery,
    isSearchReady,
    page,
    setPage,
    result: isSearchReady ? result : null,
    retry,
  };
}
