import type { ArchiveLog, Movie } from "@moviemo/types";

// 이달의 관람 횟수는 재관람을 포함하고, 포스터는 영화마다 이번 달 마지막 입력 한 장만 쓴다.
export function monthlyPreview(logs: ArchiveLog[], catalog: Movie[], month: string) {
  const latest = new Map<string, ArchiveLog>();
  let count = 0;
  for (const log of logs) {
    if (!log.watchedOn.startsWith(month)) continue;
    count++;
    const previous = latest.get(log.movieId);
    if (!previous || previous.createdAt <= log.createdAt) latest.set(log.movieId, log);
  }
  const movies = new Map(catalog.map(movie => [movie.id, movie]));
  const posters = [...latest.values()]
    .sort((left, right) => right.watchedOn.localeCompare(left.watchedOn))
    .flatMap(log => movies.get(log.movieId) ?? [])
    .slice(0, 4);
  return { count, posters };
}
