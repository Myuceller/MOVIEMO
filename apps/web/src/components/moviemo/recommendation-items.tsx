"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import { Bookmark } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import {
  describeBasis, describeReason, describeShortReason, isReadableName, ROLE_LABELS, ROLE_PERSON_NAMES, sharedRoles,
  type CategorySummary, type Recommendation,
} from "@/lib/movie-recommendation";
import type { ThemeKey } from "@/lib/scene-model";
import type { Movie } from "@/types/movie";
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
  const isSaved = watchlist.isSaved(movie.id);
  return <button
    type="button"
    className={`${app.bookmark} ${className}`}
    aria-label={`${movie.title} ${isSaved ? "보고 싶은 영화에서 빼기" : "보고 싶은 영화에 저장"}`}
    aria-pressed={isSaved}
    aria-disabled={watchlist.isBusy}
    onClick={() => watchlist.onToggle(movie)}
  >
    <Bookmark size={17} fill={isSaved ? "currentColor" : "none"} />
  </button>;
}

function RoleTags({ recommendation }: { recommendation: Recommendation }) {
  return <span className={styles.tags}>
    {sharedRoles(recommendation).map(role => <span key={role}>{ROLE_LABELS[role]}</span>)}
  </span>;
}

export function RecommendationHero({ recommendation, followedTitle, watchlist, onOpenMovie }: RecommendationProps) {
  const { movie, links } = recommendation;
  const reason = describeReason(recommendation, followedTitle);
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
        {movie.year ?? "개봉일 미정"}
        {isReadableName(links[0].personName) && ` · ${ROLE_PERSON_NAMES[links[0].role]} ${links[0].personName}`}
      </p>
      <p className={styles.reason}>{reason.lead}<strong>{reason.score}</strong>{reason.tail}</p>
      <p className={styles.synopsis}>{movie.description}</p>
      <button type="button" className={styles.save} aria-pressed={isSaved} aria-disabled={watchlist.isBusy} onClick={() => watchlist.onToggle(movie)}>
        <Bookmark size={16} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
        {isSaved ? "저장했어요" : "보고 싶은 영화"}
      </button>
    </div>
  </article>;
}

export function RecommendationRow({ recommendation, followedTitle, watchlist, onOpenMovie }: RecommendationProps) {
  const { movie } = recommendation;
  return <div className={styles.rowItem}>
    <button type="button" className={styles.row} onClick={() => onOpenMovie(movie)}>
      <Image src={movie.poster!} alt="" width={120} height={180} sizes="80px" />
      <span className={styles.rowText}>
        <RoleTags recommendation={recommendation} />
        <strong>{movie.title}</strong>
        <span className={styles.reason}>{describeShortReason(recommendation, followedTitle)}</span>
      </span>
    </button>
    <BookmarkButton movie={movie} watchlist={watchlist} />
  </div>;
}

export function NewGenrePicks({ picks, watchlist, onOpenMovie }: MovieActions & {
  picks: { genre: string; movie: Movie }[];
}) {
  return <div className={styles.newPicks}>
    {picks.map(({ genre, movie }) => <div key={movie.id}>
      <button type="button" className={styles.newPick} onClick={() => onOpenMovie(movie)}>
        <Image src={movie.poster!} alt="" width={320} height={480} sizes="(max-width: 640px) 45vw, 240px" />
        <strong>{movie.title}</strong>
        <span><em>{genre}</em> · 평이 좋은 작품이에요</span>
      </button>
      <BookmarkButton movie={movie} watchlist={watchlist} />
    </div>)}
  </div>;
}

/** Which categories the combined recommendation weighed. */
export function Basis({ categories }: { categories: CategorySummary[] }) {
  const basis = describeBasis(categories);
  if (!basis) return <p className={styles.lead}>별점과 좋아한 장르로 골랐어요.</p>;
  return <p className={styles.lead}>
    <strong>{basis.topLabel}</strong>{basis.particle} 가장 높은 비중으로
    {basis.othersPhrase ? <>,<br />{basis.othersPhrase}</> : " 고려했어요."}
  </p>;
}

export function LoadState({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed) return <div className={styles.notice}><LoadingIndicator label="영화를 고르는 중이에요" /></div>;
  return <div className={styles.notice}>
    <p>추천 영화를 불러오지 못했어요.</p>
    <button type="button" className={styles.textButton} onClick={retry}>다시 시도</button>
  </div>;
}

/** "전체" and one tab per category. */
export function CategoryTabs({ categories, selected, onSelect }: {
  categories: CategorySummary[];
  selected: ThemeKey | null;
  onSelect: (category: ThemeKey | null) => void;
}) {
  const tabs = [{ key: null, label: "전체" }, ...categories];
  const selectedIndex = tabs.findIndex(tab => tab.key === selected);
  return <nav className={styles.tabs} aria-label="추천 항목">
    {tabs.map(tab => <button type="button" key={tab.key ?? "all"} aria-pressed={selected === tab.key} onClick={() => onSelect(tab.key)}>
      {tab.label}
    </button>)}
    {/* One underline that slides to the chosen tab. */}
    <i className={styles.tabLine} style={{ "--tab-index": selectedIndex } as CSSProperties} aria-hidden="true" />
  </nav>;
}
