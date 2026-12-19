import Image from "next/image";
import { Check, Plus } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import styles from "./tier-candidate-grid.module.css";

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
