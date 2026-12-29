"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState } from "react";
import { fetchMovies } from "@/lib/api/movies";
import type { MovieListResponse } from "@/types/movie";

const MOVIE_PAGE_REUSE_MS = 30_000;

type Result = { key: string } & (
  | { status: "success"; data: MovieListResponse }
  | { status: "error"; message: string }
);

interface MovieRequestOptions {
  enabled?: boolean;
  pendingInput?: boolean;
  scope?: "korea";
}

export function useMovies(query: string, page: number, options: MovieRequestOptions = {}) {
  const { locale, region, t } = useI18n();
  const { enabled = true, pendingInput = false, scope } = options;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const key = JSON.stringify([query, page, attempt, scope, locale, region]);
  const lastSuccess = useRef<{ key: string; receivedAt: number } | null>(null);
  const currentRequest = useRef<AbortController | null>(null);

  // 한 글자 입력했다 지우는 동안은 진행 중인 요청을 살려 둔다. 검색 조건이 확정되거나 화면을 떠날 때 취소한다.
  useEffect(() => {
    return () => {
      currentRequest.current?.abort();
      currentRequest.current = null;
    };
  }, [enabled, key]);

  useEffect(() => {
    if (!enabled || pendingInput || currentRequest.current) return;
    // 입력을 취소하거나 다른 화면에서 곧바로 돌아오면 이미 표시 중인 같은 페이지를 유지한다.
    const previous = lastSuccess.current;
    if (previous?.key === key && Date.now() - previous.receivedAt < MOVIE_PAGE_REUSE_MS) return;
    lastSuccess.current = null;
    const controller = new AbortController();
    currentRequest.current = controller;
    fetchMovies(query, page, controller.signal, scope)
      .then((data) => {
        if (controller.signal.aborted) return;
        lastSuccess.current = { key, receivedAt: Date.now() };
        setResult({ key, status: "success", data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ key, status: "error", message: error instanceof Error ? error.message : t("영화 정보를 불러오지 못했습니다.") });
        }
      });
  }, [query, page, key, enabled, pendingInput, scope, t]);

  return {
    result: result?.key === key ? result : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
