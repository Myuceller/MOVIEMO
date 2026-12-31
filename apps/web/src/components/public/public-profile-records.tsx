"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { memberAuthorization, SOCIAL_UPDATED } from "@/lib/api/social";
import { SafetyActions } from "@/components/social/safety-actions";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { PublicSocial } from "@/types/public-social";
import { RecordCard, Pagination } from "@/components/social/social-cards";
import { PublicProfileSkeleton, ProfileRecordsHeading, PublicRecordsSkeleton } from "./public-profile-records-skeleton";
import styles from "@/components/social/friends-tab.module.css";

type PublicProfileRecordsProps = {
  profileId: string;
  initialData?: PublicSocial;
};

export function PublicProfileRecords(props: PublicProfileRecordsProps) {
  const { t } = useI18n();
  const { user, loading, error } = useSupabaseUser({ deferGuestAuth: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    function refresh(event: Event) {
      if (event instanceof CustomEvent && event.detail.userId === user?.id) setVersion(value => value + 1);
    }
    window.addEventListener(SOCIAL_UPDATED, refresh);
    return () => window.removeEventListener(SOCIAL_UPDATED, refresh);
  }, [user?.id]);

  if (loading) return <PublicProfileSkeleton />;
  if (error) return <p role="alert">{t(error)}</p>;
  // 서버가 미리 읽은 비회원용 결과는 로그인한 회원에게 노출하지 않는다.
  return <ProfileRecords key={`${props.profileId}:${user?.id}:${version}`} {...props}
    viewerId={user?.id} initialData={user ? undefined : props.initialData} />;
}

function ProfileRecords({ initialData, profileId, viewerId }: PublicProfileRecordsProps & { viewerId?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const feedRef = useRef<HTMLElement>(null);
  const [previousPageHeight, setPreviousPageHeight] = useState(0);
  // Only the initial visit uses the server's snapshot. Navigating back to page one reads it again.
  const [pageCursors, setPageCursors] = useState<string[] | null>(null);
  const [result, setResult] = useState<{ cursors: string[] | null; data?: PublicSocial; error?: string } | null>(null);
  const page = (pageCursors?.length ?? 0) + 1;
  const cursor = pageCursors?.at(-1);
  const initialPageData = pageCursors === null ? initialData : undefined;

  useEffect(() => {
    if (initialPageData) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page) });
    if (cursor) params.set("cursor", cursor);
    params.set("profile", profileId);

    async function loadPage() {
      try {
        const headers = viewerId ? await memberAuthorization(viewerId) : undefined;
        const response = await fetch(`/api/public/social?${params}`, { headers, signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.message || defineMessage("공개 기록을 불러오지 못했습니다."));
        if (!controller.signal.aborted) setResult({ cursors: pageCursors, data: body });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ cursors: pageCursors, error: error instanceof Error ? error.message : defineMessage("다시 시도해 주세요.") });
        }
      }
    }

    void loadPage();
    return () => controller.abort();
  }, [cursor, page, pageCursors, profileId, initialPageData, viewerId]);

  const requestedPage = result?.cursors === pageCursors ? result : null;
  const pageData = initialPageData ?? requestedPage?.data;
  const pageError = requestedPage?.error;
  const reservePageHeight = !requestedPage && !initialPageData && previousPageHeight > 0;
  const previousPage = result?.data ?? initialData;
  const profileName = (pageData ?? previousPage)?.profiles[0]?.displayName;

  function changePage(targetPage: number) {
    if (targetPage === page - 1 && pageCursors?.length) {
      setPageCursors(pageCursors.slice(0, -1));
    } else if (targetPage === page + 1 && pageData?.nextCursor) {
      setPageCursors([...(pageCursors ?? []), pageData.nextCursor]);
    } else {
      return;
    }
    // Move once on intent. A slow response must not interrupt someone already scrolling.
    const feed = feedRef.current;
    if (!feed) return;
    setPreviousPageHeight(feed.getBoundingClientRect().height);
    feed.focus({ preventScroll: true });
    feed.scrollIntoView({ block: "start", behavior: "instant" });
  }

  return <section
    ref={feedRef}
    tabIndex={-1}
    className={`${styles.page} public-profile-records ${reservePageHeight ? styles.pendingFeed : ""}`}
    style={reservePageHeight ? { minHeight: previousPageHeight } : undefined}
    aria-labelledby="public-records-title"
  >
    <ProfileRecordsHeading profileName={profileName} viewerId={viewerId} />
    {!pageData && !pageError && (
      <PublicRecordsSkeleton
        label={t("공개 기록을 불러오는 중")}
        showProfileActions={profileId !== viewerId}
        previousRecordCount={previousPage?.records.length}
      />
    )}
    {!pageData && pageError && (
      <p role="alert" className={styles.feedMessage}>
        {t(pageError)}
        <button type="button" onClick={() => setPageCursors([...(pageCursors ?? [])])}>{t("다시 시도")}</button>
      </p>
    )}
    {pageData && <>
      {pageData.profiles[0] && <SafetyActions viewerId={viewerId}
        label={t("{displayName} 회원", { displayName: pageData.profiles[0].displayName })} target={{ targetType: "profile", targetUserId: profileId }} />}
      <div className={styles.recordGrid}>
        {pageData.records.map(record => {
          const movieId = encodeURIComponent(record.movie.id);
          const movieHref = /^\d+$/.test(record.movie.id)
            ? `/movies/${movieId}`
            : `/app?movie=${movieId}#discover`;
          const profileHref = `/people/${encodeURIComponent(record.userId)}`;
          return (
            <RecordCard
              key={`${record.userId}:${record.id}`}
              record={record}
              viewerId={viewerId}
              profileHref={profileHref}
              movieHref={movieHref}
              onProfile={() => router.push(profileHref)}
              onMovie={() => router.push(movieHref)}
            />
          );
        })}
      </div>
      {!pageData.records.length && <p className={styles.feedMessage}>{page === 1 ? t("아직 공개된 영화 기록이 없어요.") : t("이 페이지에 남은 공개 기록이 없어요.")}</p>}
    </>}
    <Pagination
      page={page}
      hasNext={Boolean(pageData?.nextCursor)}
      onChange={changePage}
      ariaLabel={t("공개 기록 페이지")}
      isLoading={reservePageHeight}
    />
  </section>;
}
