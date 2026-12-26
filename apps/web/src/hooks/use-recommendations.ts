"use client";

import { useMemo, useState } from "react";
import { useCrewWorks } from "@/hooks/use-crew-works";
import type { ArchiveMovie } from "@/lib/archive-movies";
import {
  findLikedGenres, mixRecommendationsForDay, rankRecommendations, summarizeCategories, toCrewRequests, type Seed,
} from "@/lib/movie-recommendation";
import { getTodayInSeoul, type FilmLog } from "@/lib/scene-model";
import type { Movie } from "@/types/movie";

/** What the recommendations need to know about the user's records. `logs` holds the latest record of each movie. */
export function useViewingHistory(movies: ArchiveMovie[], logs: FilmLog[]) {
  return useMemo(() => {
    const movieById = new Map(movies.map(movie => [movie.id, movie]));
    const loggedIds = new Set(logs.map(log => log.movieId));
    const titleKey = (movie: Movie) => `${movie.title}|${movie.year}`;
    const watched = logs.flatMap(log => movieById.get(log.movieId) ?? []);
    const watchedTitles = new Set(watched.map(titleKey));
    return {
      movieById,
      categories: summarizeCategories(logs),
      likedGenres: findLikedGenres(logs, movies),
      recordedGenres: watched.map(movie => movie.genres),
      // Only TMDB films have credits to follow; sample films have word IDs.
      canFollow: (movieId: string) => /^[1-9]\d*$/.test(movieId) && movieById.has(movieId),
      isSeen: (movie: Movie) => loggedIds.has(movie.id) || watchedTitles.has(titleKey(movie)),
    };
  }, [movies, logs]);
}

export type ViewingHistory = ReturnType<typeof useViewingHistory>;

/** `recommendations` stays undefined while the filmographies load. The order changes every day. */
export function useRecommendations(seeds: Seed[], history: ViewingHistory) {
  const { worksByMovie, failed, retry } = useCrewWorks(toCrewRequests(seeds));
  const [dayKey] = useState(getTodayInSeoul);
  const ranked = worksByMovie && rankRecommendations({
    seeds,
    worksByMovie,
    categories: history.categories,
    likedGenres: history.likedGenres,
    isSeen: history.isSeen,
  });
  const recommendations = ranked && mixRecommendationsForDay(ranked, dayKey);
  return { recommendations, failed, retry };
}
