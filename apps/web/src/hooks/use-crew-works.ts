"use client";

import { useEffect, useState } from "react";
import { fetchCrewWorks } from "@/lib/api/recommendations";
import type { CrewRequest } from "@moviemo/domain/movie-recommendation";
import type { CrewWorks } from "@moviemo/types";

/** Filmographies rarely change, so returning to the tab does not load them again. */
const loadedWorks = new Map<string, CrewWorks[]>();

async function loadWorks({ movieId, roles }: CrewRequest, signal: AbortSignal): Promise<[string, CrewWorks[]]> {
  const cacheKey = `${movieId}:${roles.join(",")}`;
  const works = loadedWorks.get(cacheKey) ?? await fetchCrewWorks(movieId, roles, signal);
  loadedWorks.set(cacheKey, works);
  return [movieId, works];
}

export function useCrewWorks(requests: CrewRequest[]) {
  const requestsJson = JSON.stringify(requests);
  const [attempt, setAttempt] = useState(0);
  const resultKey = `${attempt}:${requestsJson}`;
  const [result, setResult] = useState<{ key: string; worksByMovie: Map<string, CrewWorks[]>; failed: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const pending: CrewRequest[] = JSON.parse(requestsJson);
    // One film without credits must not empty the whole list.
    void Promise.allSettled(pending.map(request => loadWorks(request, controller.signal))).then(outcomes => {
      if (controller.signal.aborted) return;
      const loaded = outcomes.flatMap(outcome => outcome.status === "fulfilled" ? [outcome.value] : []);
      setResult({ key: resultKey, worksByMovie: new Map(loaded), failed: pending.length > 0 && loaded.length === 0 });
    });
    return () => controller.abort();
  }, [requestsJson, resultKey]);

  const current = result?.key === resultKey ? result : null;
  return {
    worksByMovie: current?.worksByMovie,
    failed: current?.failed ?? false,
    retry: () => setAttempt(value => value + 1),
  };
}
