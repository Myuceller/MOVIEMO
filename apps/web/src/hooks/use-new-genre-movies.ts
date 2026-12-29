"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import { fetchMovies } from "@/lib/api/movies";
import type { GenreMovies } from "@moviemo/types";

/** Widely rated, highly scored films of each genre. A genre that fails to load is left out. */
export function useNewGenreMovies(genres: readonly { id: number; name: string }[]) {
  const { locale, region } = useI18n();
  const catalogKey = locale + ":" + region;
  const genresJson = JSON.stringify(genres);
  const [result, setResult] = useState<{ key: string; genreMovies: GenreMovies[] } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const pending: { id: number; name: string }[] = JSON.parse(genresJson);
    void Promise.allSettled(pending.map(async genre => {
      const list = await fetchMovies("", 1, controller.signal, undefined, { genreId: genre.id, sort: "acclaimed" });
      return { genre: genre.name, movies: list.data };
    })).then(outcomes => {
      if (controller.signal.aborted) return;
      const genreMovies = outcomes.flatMap(outcome => outcome.status === "fulfilled" ? [outcome.value] : []);
      setResult({ key: catalogKey, genreMovies });
    });
    return () => controller.abort();
  }, [genresJson, catalogKey]);

  // The previous picks stay on screen while the next genres load.
  return result?.key === catalogKey ? result.genreMovies : [];
}
