import type { ArchiveMovie, Movie } from "@moviemo/types";
import { loadMovieDetail } from "../movie-data";
import { getHttpsUrl } from "../movie-detail/watch-providers";

export function getPosterUri(poster: Movie["poster"], origin: string) {
  if (poster && /^\/images\/[\w-]+\.(jpe?g|png|webp)$/.test(poster)) {
    return origin + poster;
  }
  return getHttpsUrl(poster);
}

export function getPosterCandidates(poster: Movie["poster"], origin: string): string[] {
  if (!poster || !getPosterUri(poster, origin)) return [];
  const largePosterPrefix = "https://image.tmdb.org/t/p/w500/";
  if (!poster.startsWith(largePosterPrefix)) return [poster];
  // 먼저 이미 앱에서 받은 원본을 재사용하고, 실패하면 달력 한 칸에 맞는 크기로 재시도한다.
  return [poster, poster.replace("/w500/", "/w185/")];
}

export async function fetchUpdatedPosterCandidates(
  movie: ArchiveMovie,
  origin: string,
  signal: AbortSignal,
) {
  if (movie.source !== "tmdb" || !/^\d+$/.test(movie.id)) return [];
  const detail = await loadMovieDetail({ id: movie.id, baseUrl: origin, signal });
  if (detail.id !== movie.id || detail.poster === movie.poster) return [];
  return getPosterCandidates(detail.poster, origin);
}
