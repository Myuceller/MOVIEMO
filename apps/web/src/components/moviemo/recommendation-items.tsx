"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { Bookmark } from "lucide-react";
import { RecommendationRowsSkeleton } from "./recommendation-layout";
import {
  describeBasis, describeReason, describeShortReason, isReadableName, ROLE_LABELS, ROLE_PERSON_NAMES, sharedRoles,
  type CategorySummary, type Recommendation,
} from "@moviemo/domain/movie-recommendation";
import type { Movie } from "@moviemo/types";
import app from "./moviemo.module.css";
import styles from "./recommendation-page.module.css";

/** Saving films to watch later; the same list as the "보고 싶은 영화" filter. */
export interface WatchlistControls {
  isSaved: (movieId: string) => boolean;
  isBusy: boolean;
  onToggle: (movie: Movie) => void;
}

interface MovieActions {
  watchlist: WatchlistControls;
  onOpenMovie: (movie: Movie) => void;
}

interface RecommendationProps extends MovieActions {
  recommendation: Recommendation;
  followedTitle: string;
}

function BookmarkButton({ movie, watchlist, className = "" }: { movie: Movie; watchlist: WatchlistControls; className?: string }) {
  const { t } = useI18n();
  const isSaved = watchlist.isSaved(movie.id);
  return <button
    type="button"
    className={`${app.bookmark} ${className}`}
    aria-label={`${movie.title} ${isSaved ? t("보고 싶은 영화에서 빼기") : t("보고 싶은 영화에 저장")}`}
    aria-pressed={isSaved}
    aria-disabled={watchlist.isBusy}
    onClick={() => watchlist.onToggle(movie)}
  >
    <Bookmark size={17} fill={isSaved ? "currentColor" : "none"} />
  </button>;
}

function RoleTags({ recommendation }: { recommendation: Recommendation }) {
  const { t } = useI18n();
  return <span className={styles.tags}>
    {sharedRoles(recommendation).map(role => <span key={role}>{t(ROLE_LABELS[role])}</span>)}
  </span>;
}

export function RecommendationHero({ recommendation, followedTitle, watchlist, onOpenMovie }: RecommendationProps) {
  const { locale, t } = useI18n();
  const { movie, links } = recommendation;
  const reason = describeReason(recommendation, followedTitle, { locale, t });
  const isSaved = watchlist.isSaved(movie.id);
  return <article className={styles.hero}>
    <Image className={styles.heroPoster} src={movie.poster!} alt="" width={320} height={480} sizes="(max-width: 640px) 40vw, 240px" />
    <div className={styles.heroText}>
      <RoleTags recommendation={recommendation} />
      {/* Narrow screens save with the icon, wide screens with the labelled button below. */}
      <BookmarkButton movie={movie} watchlist={watchlist} className={styles.heroBookmark} />
      <h2>
        {/* Its hit area covers the whole card. */}
        <button type="button" className={styles.heroOpen} onClick={() => onOpenMovie(movie)}>{movie.title}</button>
      </h2>
      <p className={styles.meta}>
        {movie.year ?? t("개봉일 미정")}
        {isReadableName(links[0].personName) && ` · ${t(ROLE_PERSON_NAMES[links[0].role])} ${links[0].personName}`}
      </p>
      <p className={styles.reason}>{reason.lead}<strong>{reason.score}</strong>{reason.tail}</p>
      <p className={styles.synopsis}>{movie.description}</p>
      <button type="button" className={styles.save} aria-pressed={isSaved} aria-disabled={watchlist.isBusy} onClick={() => watchlist.onToggle(movie)}>
        <Bookmark size={16} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
        {isSaved ? t("저장했어요") : t("보고 싶은 영화")}
      </button>
    </div>
  </article>;
}

export function RecommendationRow({ recommendation, followedTitle, watchlist, onOpenMovie }: RecommendationProps) {
  const language = useI18n();
  const { movie } = recommendation;
  return <div className={styles.rowItem}>
    <button type="button" className={styles.row} onClick={() => onOpenMovie(movie)}>
      <Image className={styles.rowPoster} src={movie.poster!} alt="" width={120} height={180} sizes="80px" />
      <span className={styles.rowText}>
        <RoleTags recommendation={recommendation} />
        <strong>{movie.title}</strong>
        <span className={styles.reason}>{describeShortReason(recommendation, followedTitle, language)}</span>
      </span>
    </button>
    <BookmarkButton movie={movie} watchlist={watchlist} />
  </div>;
}

export function NewGenrePicks({ picks, watchlist, onOpenMovie }: MovieActions & {
  picks: { genre: string; movie: Movie }[];
}) {
  const { t } = useI18n();
  return <div className={styles.newPicks}>
    {picks.map(({ genre, movie }) => <div key={movie.id}>
      <button type="button" className={styles.newPick} onClick={() => onOpenMovie(movie)}>
        <Image src={movie.poster!} alt="" width={320} height={480} sizes="(max-width: 640px) 45vw, 240px" />
        <strong>{movie.title}</strong>
        <span><em>{t(genre)}</em> {t("· 평이 좋은 작품이에요")}</span>
      </button>
      <BookmarkButton movie={movie} watchlist={watchlist} />
    </div>)}
  </div>;
}

/** Which categories the combined recommendation weighed. */
export function Basis({ categories }: { categories: CategorySummary[] }) {
  const { locale, t } = useI18n();
  const basis = describeBasis(categories, { locale, t });
  if (!basis) return <p className={styles.lead}>{t("별점과 좋아한 장르로 골랐어요.")}</p>;
  if (locale === "en") {
    return <p className={styles.lead}><strong>{basis.topLabel}</strong>{basis.othersPhrase}</p>;
  }
  return <p lang="ko" className={styles.lead}>
    <strong>{basis.topLabel}</strong>{basis.particle} 가장 높은 비중으로
    {basis.othersPhrase ? <>,<br />{basis.othersPhrase}</> : " 고려했어요."}
  </p>;
}

export function LoadState({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { t } = useI18n();
  if (!failed) return <RecommendationRowsSkeleton count={3} />;
  return <div className={styles.notice}>
    <p>{t("추천 영화를 불러오지 못했어요.")}</p>
    <button type="button" className={styles.textButton} onClick={retry}>{t("다시 시도")}</button>
  </div>;
}
