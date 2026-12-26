"use client";
import { ArrowLeft } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ListFilms } from "@/components/moviemo/film-list-gallery";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { fetchSharedGroupList } from "@/lib/api/groups";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmList } from "@/types/film-list";
import styles from "./group-detail.module.css";

/** A list someone shared with the group, opened from the list tab. */
export function GroupSharedList({ groupId, userId, listId, onBack, onMovie }: {
  groupId: string;
  userId: string;
  listId: string | null;
  onBack: () => void;
  onMovie: (movie: ArchiveMovie) => void;
}) {
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const [list, setList] = useState<FilmList | null>(null);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    backButtonRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!listId) return;
    const controller = new AbortController();
    fetchSharedGroupList({ groupId, userId, listId, signal: controller.signal })
      .then(filmList => {
        if (!controller.signal.aborted) setList(filmList);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setError(error instanceof Error ? error.message : "리스트를 불러오지 못했어요.");
      });
    return () => controller.abort();
  }, [groupId, userId, listId, retryCount]);

  function retry() {
    setError("");
    setRetryCount(count => count + 1);
  }

  return <div className={styles.screen}>
    <div className={styles.top}>
      <button type="button" ref={backButtonRef} className={styles.back} onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> 리스트
      </button>
    </div>
    {!listId && <p role="alert" className={styles.alert}>더 이상 공유되지 않는 리스트예요.</p>}
    {listId && error && <p role="alert" className={styles.alert}>
      {error} <button type="button" className={styles.link} onClick={retry}>다시 시도</button>
    </p>}
    {listId && !error && !list && <LoadingIndicator size="small" label="리스트를 불러오는 중…" />}
    {listId && list && <>
      <header className={styles.sharedListHeader}>
        <h1>{list.title}</h1>
        <p>{list.items.length}편 · {list.ownerName}</p>
        {list.description && <p className={styles.sharedListDescription}>{list.description}</p>}
      </header>
      <ListFilms list={list} onOpen={onMovie} />
    </>}
  </div>;
}
