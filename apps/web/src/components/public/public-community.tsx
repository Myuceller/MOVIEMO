"use client";
import Link from "next/link";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { memberAuthorization, SOCIAL_UPDATED } from "@/lib/api/social";
import { SafetyActions } from "@/components/social/safety-actions";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { PublicSocial } from "@/types/public-social";
import { RecordCard, Pagination } from "@/components/social/social-cards";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "@/components/social/friends-tab.module.css";

type PublicCommunityProps = {
  initialData?: PublicSocial;
  profileId?: string;
  onMovie?: (movie: ArchiveMovie) => void;
};

export function PublicCommunity(props: PublicCommunityProps) {
  const { user, loading, error } = useSupabaseUser({ deferGuestAuth: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    function refresh(event: Event) {
      if (event instanceof CustomEvent && event.detail.userId === user?.id) setVersion(value => value + 1);
    }
    window.addEventListener(SOCIAL_UPDATED, refresh);
    return () => window.removeEventListener(SOCIAL_UPDATED, refresh);
  }, [user?.id]);

  if (loading) return <ContentSkeleton variant="records" count={6} label="공개 범위를 확인하는 중" />;
  if (error) return <p role="alert">{error}</p>;
  // 서버가 미리 읽은 비회원용 결과는 로그인한 회원에게 노출하지 않는다.
  return <PublicFeed key={`${props.profileId}:${user?.id}:${version}`} {...props}
    viewerId={user?.id} initialData={user ? undefined : props.initialData} />;
}

function PublicFeed({ initialData, profileId, onMovie, viewerId }: PublicCommunityProps & { viewerId?: string }) {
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
    if (profileId) params.set("profile", profileId);

    async function loadPage() {
      try {
        const headers = viewerId ? await memberAuthorization(viewerId) : undefined;
        const response = await fetch(`/api/public/social?${params}`, { headers, signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.message || "공개 기록을 불러오지 못했습니다.");
        if (!controller.signal.aborted) setResult({ cursors: pageCursors, data: body });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ cursors: pageCursors, error: error instanceof Error ? error.message : "다시 시도해 주세요." });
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
    className={`${styles.page} public-community ${reservePageHeight ? styles.pendingFeed : ""}`}
    style={reservePageHeight ? { minHeight: previousPageHeight } : undefined}
    aria-labelledby="public-records-title"
  >
    <div className={styles.heading}><div><span className={styles.eyebrow}>SCENES WE SHARE</span><h1 id="public-records-title">{profileId && pageData?.profiles[0] ? `${pageData.profiles[0].displayName}의 장면` : "함께 보는 영화 기록"}</h1><p>공개로 설정된 별점과 감상을 로그인 없이 읽어보세요.</p></div>{viewerId ? <Link href="/app">기록 남기기 ↗</Link> : <Link href="/login" prefetch={false}>로그인하고 기록 남기기 ↗</Link>}</div>
    {!pageData && !pageError && (reservePageHeight ? (
      <ContentSkeleton variant="records" count={6} label="공개 기록을 불러오는 중" />
    ) : (
      <div className={styles.feedMessage}>
        <LoadingIndicator size="small" label="공개 기록을 불러오는 중" />
      </div>
    ))}
    {!pageData && pageError && (
      <p role="alert" className={styles.feedMessage}>
        {pageError}
        <button type="button" onClick={() => setPageCursors([...(pageCursors ?? [])])}>다시 시도</button>
      </p>
    )}
    {pageData && <>
      {profileId && pageData.profiles[0] && <SafetyActions viewerId={viewerId}
        label={`${pageData.profiles[0].displayName} 회원`} target={{ targetType: "profile", targetUserId: profileId }} />}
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
              movieHref={onMovie ? undefined : movieHref}
              onProfile={() => router.push(profileHref)}
              onMovie={() => {
                if (onMovie) onMovie(record.movie);
                else router.push(movieHref);
              }}
            />
          );
        })}
      </div>
      {!pageData.records.length && <p className={styles.feedMessage}>{page === 1 ? "아직 공개된 영화 기록이 없어요." : "이 페이지에 남은 공개 기록이 없어요."}</p>}
    </>}
    <Pagination
      page={page}
      hasNext={Boolean(pageData?.nextCursor)}
      onChange={changePage}
      ariaLabel="공개 기록 페이지"
      isLoading={reservePageHeight}
    />
  </section>;
}
