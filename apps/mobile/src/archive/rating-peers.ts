import type { ArchiveLog, Movie } from "@moviemo/types";
import { requestJson } from "../native-api";
import type { ArchiveOverview } from "./overview";

export interface RatingPeer {
  movie: Pick<Movie, "id" | "title" | "poster">;
  log: Pick<ArchiveLog, "id" | "watchedOn" | "review" | "spoiler">;
}

export function indexPeerCounts(watchedRatings: ArchiveOverview["watchedRatings"], currentMovieId: string) {
  const counts = new Map<number, number>();
  for (const [id, rating] of watchedRatings) {
    if (id === currentMovieId || rating === null) continue;
    const tenths = Math.round(rating * 10);
    counts.set(tenths, (counts.get(tenths) ?? 0) + 1);
  }
  return counts;
}

export function ratingPeersPath(movieId: string, ratingTenths: number, count: number) {
  if (!count) return null;
  return "/api/archive/rating-peers?ratingTenths=" + ratingTenths + "&movieId=" + encodeURIComponent(movieId);
}

function validRatingPeer(entry: RatingPeer) {
  const { movie, log } = entry ?? {};
  return typeof movie?.id === "string" && typeof movie.title === "string" && typeof movie.poster === "string"
    && typeof log?.id === "string" && typeof log.watchedOn === "string"
    && typeof log.review === "string" && typeof log.spoiler === "boolean";
}

export async function fetchRatingPeers(origin: string, path: string, token: string, signal: AbortSignal) {
  const { peers } = await requestJson<{ peers: RatingPeer[] }>(origin, path, token, { signal });
  if (!Array.isArray(peers) || !peers.every(validRatingPeer)) {
    throw new Error("비교할 영화 정보를 확인하지 못했어요.");
  }
  return peers;
}
