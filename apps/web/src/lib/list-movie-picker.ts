import type { ArchiveMovie } from "./archive-movies";
import type { FilmLog } from "./scene-model";
export type WatchedSort =
  "watched-desc" | "watched-asc" | "rating-desc" | "rating-asc" | "title" | "recorded";
export const watchedSortLabels: Record<WatchedSort, string> = {
  "watched-desc": "최근 본 날짜순",
  "watched-asc": "오래된 관람일순",
  "rating-desc": "내 별점 높은순",
  "rating-asc": "내 별점 낮은순",
  title: "가나다순",
  recorded: "최근 기록순",
};
const titleCollator = new Intl.Collator("ko");
/** Receives this user's latest log per movie. Unknown dates/ratings always sort last. */
export function sortWatchedMovies(
  movies: ArchiveMovie[],
  logs: Pick<FilmLog, "movieId" | "rating" | "watchedOn" | "createdAt">[],
  query: string,
  sort: WatchedSort,
) {
  const logsByMovieId = new Map(logs.map((log) => [log.movieId, log]));
  const normalizedSearchQuery = query.trim().toLocaleLowerCase().replace(/\s/g, "");
  const compareMovieTitles = (leftMovie: ArchiveMovie, rightMovie: ArchiveMovie) =>
    titleCollator.compare(leftMovie.title, rightMovie.title) ||
    leftMovie.id.localeCompare(rightMovie.id);

  return movies
    .filter(
      (movie) =>
        logsByMovieId.has(movie.id) &&
        [movie.title, movie.originalTitle].some((title) =>
          title.toLocaleLowerCase().replace(/\s/g, "").includes(normalizedSearchQuery),
        ),
    )
    .sort((leftMovie, rightMovie) => {
      const leftLog = logsByMovieId.get(leftMovie.id)!;
      const rightLog = logsByMovieId.get(rightMovie.id)!;

      if (sort === "title") {
        return compareMovieTitles(leftMovie, rightMovie);
      }

      if (sort === "rating-desc" || sort === "rating-asc") {
        if (leftLog.rating === null || rightLog.rating === null) {
          if (leftLog.rating === rightLog.rating) {
            return compareMovieTitles(leftMovie, rightMovie);
          }
          return leftLog.rating === null ? 1 : -1;
        }
        const ratingOrder =
          sort === "rating-desc"
            ? rightLog.rating - leftLog.rating
            : leftLog.rating - rightLog.rating;
        return ratingOrder || compareMovieTitles(leftMovie, rightMovie);
      }

      if (sort === "recorded") {
        return (
          rightLog.createdAt.localeCompare(leftLog.createdAt) ||
          compareMovieTitles(leftMovie, rightMovie)
        );
      }

      if (!leftLog.watchedOn || !rightLog.watchedOn) {
        if (leftLog.watchedOn === rightLog.watchedOn) {
          return compareMovieTitles(leftMovie, rightMovie);
        }
        return !leftLog.watchedOn ? 1 : -1;
      }

      const viewingDateOrder =
        sort === "watched-desc"
          ? rightLog.watchedOn.localeCompare(leftLog.watchedOn)
          : leftLog.watchedOn.localeCompare(rightLog.watchedOn);
      return viewingDateOrder || compareMovieTitles(leftMovie, rightMovie);
    });
}
