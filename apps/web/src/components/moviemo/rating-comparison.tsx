"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { requestArchiveResource } from "@/lib/api/archive";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { AccountId, FilmLog } from "@/lib/scene-model";
import { ratingPeers } from "@/lib/collection-insights";
import type { RatingPeer } from "@/types/rating-peer";
import styles from "./rating-comparison.module.css";

const COMPARISON_DELAY_MS = 150;

type RatingComparisonProps = {
  movies: ArchiveMovie[];
  logs: FilmLog[];
  user: AccountId;
  movieId: string;
  rating: number | null;
  isAdjusting: boolean;
  watchedRatings?: ReadonlyMap<string, number | null>;
};

type PeerResponse = { key: string } & (
  | { status: "ready"; peers: RatingPeer[] }
  | { status: "failed" }
);

function useRatingPeers(user: string, movieId: string, ratingTenths: number | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<PeerResponse | null>(null);
  const key = JSON.stringify([user, movieId, ratingTenths, attempt]);

  useEffect(() => {
    if (ratingTenths === null) return;
    const controller = new AbortController();
    const path = `/api/archive/rating-peers?ratingTenths=${ratingTenths}&movieId=${encodeURIComponent(movieId)}`;
    requestArchiveResource<{ peers: RatingPeer[] }>(path, user, controller.signal)
      .then(({ peers }) => {
        if (!controller.signal.aborted) setResult({ key, status: "ready", peers });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, status: "failed" });
      });
    return () => controller.abort();
  }, [key, user, movieId, ratingTenths]);

  return { result: result?.key === key ? result : null, retry: () => setAttempt(value => value + 1) };
}

export function RatingComparison({ movies, logs, user, movieId, rating, isAdjusting, watchedRatings }: RatingComparisonProps) {
  const [comparisonRating, setComparisonRating] = useState(watchedRatings ? null : rating);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // 저장할 점수는 이미 확정된 상태다. 다음 조작이 시작되면 비교 목록 갱신만 미룬다.
  useEffect(() => {
    if (isAdjusting || comparisonRating === rating) return;
    const timer = window.setTimeout(() => {
      setComparisonRating(rating);
      setSelectedId(null);
    }, COMPARISON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [rating, comparisonRating, isAdjusting]);

  const localPeers = useMemo(() => {
    if (watchedRatings) return [];
    return ratingPeers(movies, logs, user, movieId, comparisonRating);
  }, [movies, logs, user, movieId, comparisonRating, watchedRatings]);
  const ratingTenths = comparisonRating === null ? null : Math.round(comparisonRating * 10);
  const peerCount = useMemo(() => {
    if (!watchedRatings || ratingTenths === null) return 0;
    let count = 0;
    for (const [id, score] of watchedRatings) {
      if (id !== movieId && score !== null && Math.round(score * 10) === ratingTenths) count++;
    }
    return count;
  }, [watchedRatings, movieId, ratingTenths]);
  const { result, retry } = useRatingPeers(user, movieId, peerCount > 0 ? ratingTenths : null);
  if (rating === null || comparisonRating === null) return null;

  const peers = result?.status === "ready" ? result.peers : localPeers;
  const isLoading = peerCount > 0 && !result;
  const scoreLabel = `${comparisonRating.toFixed(1)}점`;
  const selected = peers.find(item => item.log.id === selectedId);
  const hasPeers = peers.length > 0;
  const hasError = result?.status === "failed";
  return (
    <section className={styles.comparison} aria-label="같은 별점의 영화 비교">
      <div className={styles.heading}>
        <h4>내 <b>{scoreLabel}</b>은 이런 영화 <small>{isLoading || hasError ? peerCount : peers.length}편</small></h4>
      </div>
      <p className={styles.description} role="status">
        {isLoading && "같은 별점의 영화를 불러오고 있어요."}
        {hasError && <>비교할 영화를 불러오지 못했어요. <button type="button" onClick={retry}>다시 시도</button></>}
        {hasPeers && "이 영화에도 같은 마음인가요? 포스터를 눌러 당시 감상과 비교해 보세요."}
        {!hasPeers && !isLoading && !hasError && "아직 같은 점수를 준 다른 영화가 없어요. 이 점수의 첫 기준이 되어줄 영화네요."}
      </p>
      <div className={styles.posterArea} data-filled={hasPeers || isLoading}>
        {hasPeers && (
          <div key={scoreLabel} className={styles.rail} aria-label={`${scoreLabel}으로 평가한 다른 영화`}>
            {peers.map(({ movie, log }) => (
              <button
                type="button"
                key={movie.id}
                aria-label={`${movie.title} ${scoreLabel} 감상 비교`}
                aria-pressed={selectedId === log.id}
                onClick={() => setSelectedId(selectedId === log.id ? null : log.id)}
              >
                <span className={styles.poster}>
                  <Image src={movie.poster} width={160} height={240} sizes="110px" alt="" />
                </span>
                <strong>{movie.title}</strong>
              </button>
            ))}
          </div>
        )}
      </div>
      {selected && (
        <div className={styles.review} key={selected.log.id}>
          <div>
            <strong>{selected.movie.title}</strong>
            <span>{selected.log.watchedOn || "관람일 미정"}{selected.log.spoiler ? " · 스포일러 포함" : ""}</span>
            <button type="button" aria-label="비교 감상 접기" onClick={() => setSelectedId(null)}>
              <X size={15} />
            </button>
          </div>
          <p>{selected.log.review || "별점만 남긴 영화예요. 저장된 리뷰는 없어요."}</p>
        </div>
      )}
    </section>
  );
}
