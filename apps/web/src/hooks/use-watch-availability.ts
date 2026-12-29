"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import {
  announceWatchAvailability,
  requestMovieWatchAvailability,
  requestWatchlistAvailability,
  WATCH_AVAILABILITY_UPDATED,
  type WatchAvailabilityUpdate,
} from "@/lib/api/watch-providers";
import {
  WATCH_PROVIDER_BATCH_SIZE,
  type MovieWatchAvailability,
  type WatchAvailability,
} from "@/types/watch-providers";

type AvailabilityRequest = { version: number; manual: boolean };
type MovieAvailabilityResult = {
  key: string;
  availability: MovieWatchAvailability | null;
};

function useAvailabilityExpiration(expiresAtMs: number, onExpire: () => void) {
  useEffect(() => {
    if (!Number.isFinite(expiresAtMs)) {
      return;
    }

    function recheckAfterExpiry() {
      if (Date.now() >= expiresAtMs) {
        onExpire();
      }
    }

    const timer = window.setTimeout(recheckAfterExpiry, Math.max(0, expiresAtMs - Date.now()));
    document.addEventListener("visibilitychange", recheckAfterExpiry);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", recheckAfterExpiry);
    };
  }, [expiresAtMs, onExpire]);
}

export function useMovieWatchAvailability(movieId: string) {
  const [request, setRequest] = useState<AvailabilityRequest>({ version: 0, manual: false });
  const [result, setResult] = useState<MovieAvailabilityResult | null>(null);
  const { region } = useI18n();
  const key = region + ":" + movieId + ":" + request.version;
  const current = result?.key === key ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    if (request.manual) {
      announceWatchAvailability({ movieId, region, availability: null });
    }

    async function loadAvailability() {
      let availability: MovieWatchAvailability | null = null;
      try {
        availability = await requestMovieWatchAvailability(movieId, controller.signal);
      } catch {
        if (controller.signal.aborted) {
          return;
        }
      }

      if (!controller.signal.aborted) {
        setResult({ key, availability });
        announceWatchAvailability({ movieId, region, availability });
      }
    }

    void loadAvailability();
    return () => controller.abort();
  }, [key, movieId, region, request.manual]);

  useAvailabilityExpiration(
    Date.parse(current?.availability?.expiresAt ?? ""),
    () => setRequest((previous) => previous.version === request.version
      ? { version: previous.version + 1, manual: false }
      : previous),
  );

  return {
    availability: current?.availability ?? null,
    isLoading: current === null,
    recheck: () => setRequest((previous) => ({ version: previous.version + 1, manual: true })),
  };
}

interface WatchlistSnapshot {
  key: string;
  movies: Map<string, WatchAvailability | null>;
  checkedCount: number;
  nowMs: number;
}

export function useWatchlistAvailability(activeMovieIds: string) {
  const [version, setVersion] = useState(0);
  const [requestedMovieIds, setRequestedMovieIds] = useState(activeMovieIds);
  if (requestedMovieIds !== activeMovieIds) {
    // A newly opened filter must never flash results from its previous run.
    setRequestedMovieIds(activeMovieIds);
    setVersion((previous) => previous + 1);
  }
  const [snapshot, setSnapshot] = useState<WatchlistSnapshot | null>(null);
  const { region } = useI18n();
  const key = region + ":" + activeMovieIds + ":" + version;
  const current = activeMovieIds && snapshot?.key === key ? snapshot : null;

  useEffect(() => {
    if (!activeMovieIds) {
      return;
    }

    const controller = new AbortController();
    const movieIds = activeMovieIds.split(",");
    const activeIds = new Set(movieIds);
    const newerChecks = new Map<string, WatchAvailability | null>();

    const publish = (entries: [string, WatchAvailability | null][], checkedCount: number) => {
      const nowMs = Date.now();
      setSnapshot((previous) => {
        const currentSnapshot = previous?.key === key ? previous : null;
        const movies = new Map(currentSnapshot?.movies);
        for (const [movieId, availability] of entries) {
          movies.set(movieId, availability);
        }
        return { key, movies, checkedCount: Math.max(checkedCount, currentSnapshot?.checkedCount ?? 0), nowMs };
      });
    };

    async function loadWatchlist() {
      for (let offset = 0; offset < movieIds.length; offset += WATCH_PROVIDER_BATCH_SIZE) {
        const batch = movieIds.slice(offset, offset + WATCH_PROVIDER_BATCH_SIZE);
        let movies: Record<string, WatchAvailability | null> = {};
        try {
          ({ movies } = await requestWatchlistAvailability(batch, controller.signal));
        } catch {
          // This batch stays unconfirmed while other batches continue.
        }
        if (controller.signal.aborted) {
          return;
        }
        publish(
          batch.map((movieId) => [
            movieId,
            newerChecks.has(movieId) ? newerChecks.get(movieId) ?? null : movies[movieId] ?? null,
          ]),
          offset + batch.length,
        );
      }
    }

    function updateMovie(event: Event) {
      const { movieId, region: updatedRegion, availability } = (event as CustomEvent<WatchAvailabilityUpdate>).detail;
      if (updatedRegion !== region) return;
      if (activeIds.has(movieId)) {
        newerChecks.set(movieId, availability);
        publish([[movieId, availability]], 0);
      }
    }

    window.addEventListener(WATCH_AVAILABILITY_UPDATED, updateMovie);
    void loadWatchlist();
    return () => {
      controller.abort();
      window.removeEventListener(WATCH_AVAILABILITY_UPDATED, updateMovie);
    };
  }, [activeMovieIds, key, region]);

  let expiresAtMs = Infinity;
  if (current) {
    for (const availability of current.movies.values()) {
      if (availability) {
        const expiresAt = Date.parse(availability.expiresAt);
        if (Number.isFinite(expiresAt)) {
          expiresAtMs = Math.min(expiresAt, expiresAtMs);
        }
      }
    }
  }

  useAvailabilityExpiration(
    expiresAtMs,
    () => setVersion((previous) => previous === version ? previous + 1 : previous),
  );

  return {
    snapshot: current,
    retry: () => setVersion((previous) => previous + 1),
  };
}
