"use client";

import Image from "next/image";
import { ChevronRight } from "lucide-react";
import {
  describeReason, describeShortReason, isReadableName, ROLE_LABELS, ROLE_PERSON_NAMES, sharedRoles, type CategorySummary, type Recommendation,
} from "@/lib/movie-recommendation";
import type { ThemeKey } from "@/lib/scene-model";
import type { Movie } from "@/types/movie";
import styles from "./recommendation-page.module.css";

interface RecommendationProps {
  recommendation: Recommendation;
  followedTitle: string;
  onOpenMovie: (movie: Movie) => void;
}

function RoleTags({ recommendation }: { recommendation: Recommendation }) {
  return <span className={styles.tags}>
    {sharedRoles(recommendation).map(role => <span key={role}>{ROLE_LABELS[role]}</span>)}
  </span>;
}

export function RecommendationHero({ recommendation, followedTitle, onOpenMovie }: RecommendationProps) {
  const { movie, links } = recommendation;
  const reason = describeReason(recommendation, followedTitle);
  return <article className={styles.hero}>
    <button type="button" className={styles.heroPoster} aria-label={`${movie.title} 자세히 보기`} onClick={() => onOpenMovie(movie)}>
      <Image src={movie.poster!} alt="" width={320} height={480} sizes="(max-width: 640px) 40vw, 240px" />
    </button>
    <div className={styles.heroText}>
      <RoleTags recommendation={recommendation} />
      <h2>{movie.title}</h2>
      <p className={styles.meta}>
        {movie.year ?? "개봉일 미정"}
        {isReadableName(links[0].personName) && ` · ${ROLE_PERSON_NAMES[links[0].role]} ${links[0].personName}`}
      </p>
      <p className={styles.reason}>{reason.lead}<strong>{reason.score}</strong>{reason.tail}</p>
      <button type="button" className={styles.pill} onClick={() => onOpenMovie(movie)}>자세히 보기</button>
    </div>
  </article>;
}

export function RecommendationRow({ recommendation, followedTitle, onOpenMovie }: RecommendationProps) {
  const { movie } = recommendation;
  return <button type="button" className={styles.row} onClick={() => onOpenMovie(movie)}>
    <Image src={movie.poster!} alt="" width={120} height={180} sizes="80px" />
    <span className={styles.rowText}>
      <RoleTags recommendation={recommendation} />
      <strong>{movie.title}</strong>
      <span className={styles.reason}>{describeShortReason(recommendation, followedTitle)}</span>
    </span>
    <ChevronRight size={20} aria-hidden="true" />
  </button>;
}

export function NewGenrePicks({ picks, onOpenMovie }: {
  picks: { genre: string; movie: Movie }[];
  onOpenMovie: (movie: Movie) => void;
}) {
  return <div className={styles.newPicks}>
    {picks.map(({ genre, movie }) => <button type="button" key={movie.id} onClick={() => onOpenMovie(movie)}>
      <Image src={movie.poster!} alt="" width={320} height={480} sizes="(max-width: 640px) 45vw, 240px" />
      <strong>{movie.title}</strong>
      <span><em>{genre}</em> · 평이 좋은 작품이에요</span>
    </button>)}
  </div>;
}

export function CategoryStrip({ categories, selected, onSelect }: {
  categories: CategorySummary[];
  selected?: ThemeKey;
  onSelect: (category: ThemeKey) => void;
}) {
  return <div className={styles.strip}>
    {categories.map(category => <button
      type="button"
      key={category.key}
      className={category.count === 0 ? styles.unrated : undefined}
      aria-pressed={selected === category.key}
      onClick={() => onSelect(category.key)}
    >
      <b>{category.average?.toFixed(1) ?? "–"}</b>
      <span>{category.label}</span>
      <small>{category.count ? `${category.count}편` : "아직"}</small>
    </button>)}
  </div>;
}
