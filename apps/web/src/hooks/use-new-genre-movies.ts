"use client";

import { useEffect, useState } from "react";
import { fetchMovies } from "@/lib/api/movies";
import type { Movie } from "@/types/movie";

export interface GenreMovies {
  genre: string;
  movies: Movie[];
}

/** Widely rated, highly scored films of each genre. A genre that fails to load is left out. */
export function useNewGenreMovies(genres: readonly { id: number; name: string }[]) {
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
      setResult({ key: genresJson, genreMovies });
    });
    return () => controller.abort();
  }, [genresJson]);

  // The previous picks stay on screen while the next genres load.
  return result?.genreMovies ?? [];
}
