"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { requestLists } from "@/lib/api/film-lists";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { listVisibilityLabels, type FilmList } from "@/types/film-list";
import { ListFilms } from "./film-list-gallery";
import { ListLoading } from "./list-loading";
import styles from "./film-lists.module.css";

export function SharedFilmList({ id }: { id: string }) {
  const { user, loading } = useSupabaseUser();
  const memberId = user?.is_anonymous ? null : user?.id ?? null;
  const [result, setResult] = useState<{ key: string; list?: FilmList; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = `${id}:${memberId ?? "guest"}:${retry}`;

  useEffect(() => {
    if (loading) return;
    const controller = new AbortController();
    requestLists<FilmList>(memberId, `/${encodeURIComponent(id)}`, undefined, controller.signal)
      .then(list => {
        if (!controller.signal.aborted) setResult({ key, list });
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ key, error: error.message });
      });
    return () => controller.abort();
  }, [id, memberId, loading, key]);

  const current = result?.key === key ? result : null;
  const list = current?.list;
  return (
    <main id="main" className={`${styles.root} ${styles.shared}`}>
      <Link href="/">SCENELOG · 홈으로</Link>
      {!current && <ListLoading detail />}
      {current?.error && (
        <>
          <p role="alert">{current.error}</p>
          <button onClick={() => setRetry(value => value + 1)}>다시 확인</button>
          {!memberId && (
            <p>
              <Link href={loginHref(`/lists/${encodeURIComponent(id)}`)}>
                {user?.is_anonymous ? "계정 연동하고 이 리스트 다시 보기" : "로그인하고 이 리스트 다시 보기"}
              </Link>
            </p>
          )}
        </>
      )}
      {list && (
        <>
          <div className={styles.heading}>
            <h1>{list.title}</h1>
            <span className={styles.badge}>{listVisibilityLabels[list.visibility]}</span>
          </div>
          {list.description && <p className={styles.description}>{list.description}</p>}
          <p className={styles.muted}>{list.ownerName} · {list.items.length}편</p>
          <ListFilms list={list} />
          {!list.items.length && <p>아직 담긴 영화가 없어요.</p>}
        </>
      )}
    </main>
  );
}
