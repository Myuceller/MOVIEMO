"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from 'next/link';
import { useRouter } from "next/navigation";
import { HomeLogo } from '@/components/layout/home-logo';
import { loginHref } from '@/lib/supabase/auth-return-path';
import { useEffect, useState } from 'react';
import { SafetyActions } from "@/components/social/safety-actions";
import { useSupabaseUser } from '@/hooks/use-supabase-user';
import { requestLists } from '@/lib/api/film-lists';
import { listVisibilityLabels, type FilmList } from '@/types/film-list';
import { ListFilms, ListFilmsSkeleton } from './film-list-gallery';
import styles from './film-lists.module.css';

type SharedList = FilmList & { listed: boolean };

export function SharedFilmList({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const { user, loading } = useSupabaseUser();
  const viewerId = user?.id ?? null;
  const [result, setResult] = useState<{ key: string; list?: SharedList; error?: string } | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const key = JSON.stringify([id, viewerId, refreshCount]);
  const current = result?.key === key ? result : null;

  useEffect(() => {
    if (loading) return;
    const controller = new AbortController();
    async function loadList() {
      try {
        const list = await requestLists<SharedList>(viewerId, `/${encodeURIComponent(id)}`, undefined, controller.signal);
        if (!controller.signal.aborted) setResult({ key, list });
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : t("리스트를 불러오지 못했어요.");
          setResult({ key, error: message });
        }
      }
    }
    void loadList();
    return () => controller.abort();
  }, [id, viewerId, loading, key, t]);

  const ownerId = current?.list?.ownerId;
  useEffect(() => {
    if (!ownerId || ownerId === viewerId) return;
    // 다른 탭에서 공개 범위나 친구 관계가 바뀌었다면 기존 메모를 계속 표시하지 않는다.
    function recheckAccess() {
      if (document.visibilityState === "visible") setRefreshCount(value => value + 1);
    }
    function restorePage(event: PageTransitionEvent) {
      if (event.persisted) recheckAccess();
    }
    window.addEventListener("focus", recheckAccess);
    window.addEventListener("pageshow", restorePage);
    document.addEventListener("visibilitychange", recheckAccess);
    return () => {
      window.removeEventListener("focus", recheckAccess);
      window.removeEventListener("pageshow", restorePage);
      document.removeEventListener("visibilitychange", recheckAccess);
    };
  }, [ownerId, viewerId]);

  return (
    <main id="main" className={`${styles.root} ${styles.shared}`}>
      <HomeLogo />
      {!current && (
        <>
          <div className={styles.heading} aria-hidden="true">
            <h1 className={styles.skeleton} />
            <span className={`${styles.badge} ${styles.skeleton}`} />
          </div>
          <p className={`${styles.muted} ${styles.skeleton}`} aria-hidden="true" />
          <div className={`${styles.pendingReport} ${styles.skeleton}`} data-member={!!user || undefined} aria-hidden="true" />
          <ListFilmsSkeleton />
        </>
      )}
      {current?.error && (
        <>
          <p role="alert">{current.error}</p>
          <button onClick={() => setRefreshCount(value => value + 1)}>{t("다시 확인")}</button>
          {!user && (
            <p><Link href={loginHref(`/lists/${encodeURIComponent(id)}`)}>{t("로그인하고 이 리스트 다시 보기")}</Link></p>
          )}
        </>
      )}
      {current?.list && (
        <>
          <div className={styles.heading}>
            <h1>{current.list.title}</h1>
            <span className={styles.badge}>{t(listVisibilityLabels[current.list.visibility])}</span>
          </div>
          {current.list.description && <p className={styles.description}>{current.list.description}</p>}
          <p className={styles.muted}>{current.list.ownerName} · {t("{count}편", { count: current.list.items.length })}</p>
          <SafetyActions viewerId={user?.id} label={t("{name} 회원", { name: current.list.ownerName })}
            target={{ targetType: "profile", targetUserId: current.list.ownerId }}
            onBlocked={() => setResult({ key, error: t("작성자를 차단해 이 목록을 숨겼어요.") })} />
          {current.list.listed && (
            <p><Link href={"/app#lists/" + current.list.id}>{t("리스트 저장 및 관람률 보기 →")}</Link></p>
          )}
          <ListFilms list={current.list} onOpen={movie => router.push("/app?movie=" + encodeURIComponent(movie.id) + "#discover")} />
          {!current.list.items.length && <p>{t("아직 담긴 영화가 없어요.")}</p>}
        </>
      )}
    </main>
  );
}
