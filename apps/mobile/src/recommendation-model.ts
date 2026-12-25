import type { ArchiveThemeKey, Movie } from "@moviemo/types";
import type { FilmLog } from "@moviemo/domain";
import {
  chooseCategorySeeds, chooseSeeds, findLikedGenres, summarizeCategories,
} from "@moviemo/domain/movie-recommendation";

export type Category = ArchiveThemeKey | "overall";

export function recommendationHistory(latest: FilmLog[], catalog: Movie[], category: Category) {
  const titles = new Map(catalog.map(movie => [movie.id, movie]));
  const watched = latest.flatMap(log => titles.get(log.movieId) ?? []);
  const seenIds = new Set(latest.map(log => log.movieId));
  const seenTitles = new Set(watched.map(movie => movie.title + "|" + movie.year));
  const isSeen = (movie: Movie) => seenIds.has(movie.id) || seenTitles.has(movie.title + "|" + movie.year);
  const canFollow = (id: string) => /^[1-9]\d*$/.test(id) && titles.has(id);
  const seeds = category === "overall" ? chooseSeeds(latest, canFollow) : chooseCategorySeeds(latest, category, canFollow);
  const ranking = category === "overall" ? [] : latest.flatMap(log => {
    const movie = titles.get(log.movieId);
    const score = log.themes[category];
    return movie && score !== undefined ? [{ movie, score, log }] : [];
  }).sort((left, right) => right.score - left.score || left.movie.title.localeCompare(right.movie.title));

  return {
    titles, isSeen, seeds, ranking,
    recordedGenres: watched.map(movie => movie.genres),
    categories: summarizeCategories(latest),
    likedGenres: findLikedGenres(latest, catalog),
  };
}

export interface GenreMovies {
  genre: string;
  movies: Movie[];
}

export function selectNewMovies(
  groups: GenreMovies[], offset: number, isSeen: (movie: Movie) => boolean, featuredIds: string[],
) {
  const selected = new Set(featuredIds);
  return groups.flatMap(({ genre, movies }) => {
    const unseen = movies.filter(movie => movie.poster && !isSeen(movie) && !selected.has(movie.id)).slice(0, 10);
    if (!unseen.length) return [];
    const movie = unseen[offset % unseen.length];
    selected.add(movie.id);
    return [{ movie, reason: genre + " · 평소에 잘 보지 않던 장르예요." }];
  });
}
