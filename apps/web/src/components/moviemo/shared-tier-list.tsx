"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { HomeLogo } from "@/components/layout/home-logo";
import { useEffect, useState } from "react";
import { SafetyActions } from "@/components/social/safety-actions";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { requestTierLists } from "@/lib/api/tier-lists";
import skeleton from "@/components/ui/content-skeleton.module.css";
import type { TierList } from "@/types/tier-list";
import { TierListBoard, TierListBoardSkeleton } from "./tier-list-board";
import styles from "./topic-tier-lists.module.css";
export function SharedTierList({
  id
}: {
  id: string;
}) {
  const { t } = useI18n();
  const {
    user,
    loading
  } = useSupabaseUser();
  const [result, setResult] = useState<{
    key: string;
    list?: TierList;
    error?: string;
  } | null>(null);
  const key = `${id}:${user?.id ?? "guest"}`;
  useEffect(() => {
    if (loading) return;
    const controller = new AbortController();
    requestTierLists<TierList>(user?.id ?? null, `/${encodeURIComponent(id)}`, undefined, controller.signal).then(list => {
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
  }, [id, user?.id, loading, key]);
  const current = result?.key === key ? result : null;
  return (
    <main id="main" className={styles.root} style={{ maxWidth: 1000, margin: "0 auto", padding: 24 }}>
      <HomeLogo />
      {!current && (
        <>
          <div className={styles.heading} aria-hidden="true">
            <div className={styles.pendingHeading}>
              <h1 className={skeleton.block} />
              <p className={skeleton.block} />
              <span className={skeleton.block} />
            </div>
          </div>
          <TierListBoardSkeleton />
        </>
      )}
      {current?.error && (
        <>
          <p role="alert">{current.error}</p>
          {!user && <Link href={loginHref(`/tier-lists/${encodeURIComponent(id)}`)}>{t("로그인하고 다시 보기")}</Link>}
        </>
      )}
      {current?.list && !current.error && (
        <>
          <div className={styles.heading}>
            <div>
              <h1>{current.list.title}</h1>
              <p>{current.list.ownerName} · {t("{count}편", { count: current.list.items.length })}</p>
          <SafetyActions viewerId={user?.id} label={t("{name} 회원", { name: current.list.ownerName })}
            target={{ targetType: "profile", targetUserId: current.list.ownerId }}
            onBlocked={() => setResult({ key, error: t("작성자를 차단해 이 목록을 숨겼어요.") })} />
            </div>
          </div>
          <TierListBoard content={current.list} />
        </>
      )}
    </main>
  );
}
