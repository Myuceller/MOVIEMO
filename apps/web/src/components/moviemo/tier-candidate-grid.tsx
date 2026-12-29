import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { Check, Plus } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import skeleton from "@/components/ui/content-skeleton.module.css";
import styles from "./tier-candidate-grid.module.css";

export function TierCandidateGridSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.grid} role="status" aria-label={t("영화를 불러오는 중")} aria-busy="true">
      {Array.from({ length: 16 }, (_, index) => (
        <div key={index} className={styles.movieButton} aria-hidden="true">
          <span className={`${styles.poster} ${skeleton.block}`} />
          <span className={`${styles.title} ${skeleton.block}`} />
          <span className={`${styles.year} ${skeleton.block}`} />
        </div>
      ))}
    </div>
  );
}

export function TierCandidateGrid({
  movies,
  selectedIds: selectedMovieIds,
  onToggle,
}: {
  movies: ArchiveMovie[];
  selectedIds: ReadonlySet<string>;
  onToggle: (movie: ArchiveMovie) => void;
}) {
  return (
    <div className={styles.grid}>
      {movies.map((movie) => {
        const isSelected = selectedMovieIds.has(movie.id);
        const movieLabel = movie.year ? `${movie.title}, ${movie.year}` : movie.title;

        return (
          <button
            key={movie.id}
            type="button"
            className={styles.movieButton}
            aria-label={movieLabel}
            aria-pressed={isSelected}
            title={movieLabel}
            onClick={() => onToggle(movie)}
          >
            <span className={styles.poster}>
              <Image
                src={movie.poster}
                alt=""
                width={100}
                height={150}
                sizes="(max-width: 600px) 90px, 112px"
                loading="lazy"
                draggable={false}
              />
              <span className={styles.selectionMark} aria-hidden="true">
                {isSelected ? <Check size={14} /> : <Plus size={14} />}
              </span>
            </span>
            <span className={styles.title}>{movie.title}</span>
            {movie.year ? <span className={styles.year}>{movie.year}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
