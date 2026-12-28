"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { AccountId, FilmLog } from "@/lib/scene-model";
import { ratingPeers } from "@/lib/collection-insights";
import styles from "./rating-comparison.module.css";

const COMPARISON_DELAY_MS = 150;

type RatingComparisonProps = {
  movies: ArchiveMovie[];
  logs: FilmLog[];
  user: AccountId;
  movieId: string;
  rating: number | null;
  isAdjusting: boolean;
};

export function RatingComparison({ movies, logs, user, movieId, rating, isAdjusting }: RatingComparisonProps) {
  const [comparisonRating, setComparisonRating] = useState(rating);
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

  const peers = useMemo(
    () => ratingPeers(movies, logs, user, movieId, comparisonRating),
    [movies, logs, user, movieId, comparisonRating],
  );
  if (rating === null || comparisonRating === null) return null;

  const selected = peers.find(item => item.log.id === selectedId);
  const scoreLabel = `${comparisonRating.toFixed(1)}점`;
  const hasPeers = peers.length > 0;
  return (
    <section className={styles.comparison} aria-label="같은 별점의 영화 비교">
      <div className={styles.heading}>
        <h4>내 <b>{scoreLabel}</b>은 이런 영화 <small>{peers.length}편</small></h4>
      </div>
      <p className={styles.description} role="status">
        {hasPeers
          ? "이 영화에도 같은 마음인가요? 포스터를 눌러 당시 감상과 비교해 보세요."
          : "아직 같은 점수를 준 다른 영화가 없어요. 이 점수의 첫 기준이 되어줄 영화네요."}
      </p>
      <div className={styles.posterArea} data-filled={hasPeers}>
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
