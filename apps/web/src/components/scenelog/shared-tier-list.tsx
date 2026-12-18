"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { requestTierLists } from "@/lib/api/tier-lists";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import type { TierList } from "@/types/tier-list";
import { TierListBoard } from "./tier-list-board";
import styles from "./topic-tier-lists.module.css";
export function SharedTierList({
  id
}: {
  id: string;
}) {
  const { user, loading } = useSupabaseUser();
  const memberId = user?.is_anonymous ? null : user?.id ?? null;
  const [result, setResult] = useState<{
    key: string;
    list?: TierList;
    error?: string;
  } | null>(null);
  const key = `${id}:${memberId ?? "guest"}`;
  useEffect(() => {
    if (loading) return;
    const controller = new AbortController();
    requestTierLists<TierList>(memberId, `/${encodeURIComponent(id)}`, undefined, controller.signal).then(list => {
      if (!controller.signal.aborted) setResult({
        key,
        list
      });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({
        key,
        error: error.message
      });
    });
    return () => controller.abort();
  }, [id, memberId, loading, key]);
  const current = result?.key === key ? result : null;
  return (
    <main id="main" className={styles.root} style={{ maxWidth: 1000, margin: "0 auto", padding: 24 }}>
      <Link href="/">SCENELOG · 홈으로</Link>
      {!current && (
        <ContentSkeleton variant="group-detail" count={5} label="티어리스트를 불러오는 중" />
      )}
      {current?.error && (
        <>
          <p role="alert">{current.error}</p>
          {!memberId && (
            <Link href={loginHref(`/tier-lists/${encodeURIComponent(id)}`)}>
              {user?.is_anonymous ? "계정 연동하고 다시 보기" : "로그인하고 다시 보기"}
            </Link>
          )}
        </>
      )}
      {current?.list && !current.error && (
        <>
          <div className={styles.heading}>
            <div>
              <h1>{current.list.title}</h1>
              <p>{current.list.ownerName} · {current.list.items.length}편</p>
            </div>
          </div>
          <TierListBoard content={current.list} />
        </>
      )}
    </main>
  );
}
