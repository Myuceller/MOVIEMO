"use client";
import { ArrowLeft } from "lucide-react";
import { ListFilms } from "@/components/moviemo/film-list-gallery";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmList } from "@/types/film-list";
import styles from "./group-detail.module.css";

/** A list someone shared with the group, opened from the list tab. */
export function GroupSharedList({ list, onBack, onMovie }: {
  list: FilmList;
  onBack: () => void;
  onMovie: (movie: ArchiveMovie) => void;
}) {
  return <div className={styles.screen}>
    <div className={styles.top}>
      <button type="button" className={styles.back} onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> 리스트
      </button>
    </div>
    <header className={styles.sharedListHeader}>
      <h1>{list.title}</h1>
      <p>{list.items.length}편 · {list.ownerName}</p>
      {list.description && <p className={styles.sharedListDescription}>{list.description}</p>}
    </header>
    <ListFilms list={list} onOpen={onMovie} />
  </div>;
}
