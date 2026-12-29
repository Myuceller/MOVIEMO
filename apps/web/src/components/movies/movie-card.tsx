import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { Star } from "lucide-react";
import type { Movie } from "@/types/movie";
import styles from "./movie-card.module.css";

interface MovieCardProps {
  movie: Movie;
}

export function MovieCard({ movie }: MovieCardProps) {
  const { t } = useI18n();
  return (
    <article className={styles.card}>
      <div className={styles.poster}>
        {movie.poster ? (
          <Image src={movie.poster} alt={t("{title} 포스터", { title: movie.title })} fill sizes="(max-width: 600px) 44vw, (max-width: 960px) 29vw, 180px" />
        ) : <span className={styles.noPoster}>{t("포스터 준비 중")}</span>}
      </div>
      <div className={styles.heading}>
        <h3>{movie.title}</h3>
        <span className={styles.rating} aria-label={movie.rating === null ? t("평가 없음") : t("{source} 평점 5점 만점에 {rating}점", { source: movie.source === "tmdb" ? "TMDB" : t("샘플"), rating: movie.rating })}>
          <Star size={13} fill="currentColor" aria-hidden="true" />{movie.rating?.toFixed(1) ?? "—"}
        </span>
      </div>
      <p className={styles.meta}>{movie.year ?? t("개봉일 미정")}{movie.genres.length > 0 && ` · ${movie.genres.map(genre => t(genre)).join(" / ")}`}</p>
      <p className={styles.description}>{movie.description}</p>
    </article>
  );
}
