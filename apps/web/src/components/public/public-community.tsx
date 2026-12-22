"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { PublicSocial } from "@/types/public-social";
import { RecordCard, Pagination } from "@/components/social/social-cards";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "@/components/social/friends-tab.module.css";

type PublicCommunityProps = {
  inWorkspace?: boolean;
  initialData?: PublicSocial;
  profileId?: string;
  onMovie?: (movie: ArchiveMovie) => void;
};

export function PublicCommunity(props: PublicCommunityProps) {
  return <PublicFeed key={props.profileId ?? ""} {...props} />;
}

function PublicFeed({ initialData, profileId, onMovie, inWorkspace }: PublicCommunityProps) {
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
        const response = await fetch(`/api/public/social?${params}`, { signal: controller.signal, cache: "no-store" });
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
  }, [cursor, page, pageCursors, profileId, initialPageData]);

  const requestedPage = result?.cursors === pageCursors ? result : null;
  const pageData = initialPageData ?? requestedPage?.data;
  const pageError = requestedPage?.error;
  const reservePageHeight = !pageData && previousPageHeight > 0;

  function changePage(targetPage: number) {
    setPreviousPageHeight(feedRef.current?.getBoundingClientRect().height ?? 0);
    if (targetPage === page - 1 && pageCursors?.length) {
      setPageCursors(pageCursors.slice(0, -1));
    } else if (targetPage === page + 1 && pageData?.nextCursor) {
      setPageCursors([...(pageCursors ?? []), pageData.nextCursor]);
    }
  }

  return <section
    ref={feedRef}
    className={`${styles.page} public-community ${reservePageHeight ? styles.pendingFeed : ""}`}
    style={reservePageHeight ? { minHeight: previousPageHeight } : undefined}
    aria-labelledby="public-records-title"
  >
    <div className={inWorkspace ? styles.workspaceHeading : styles.heading}>
      <div>
        {!inWorkspace && <span className={styles.eyebrow}>SCENES WE SHARE</span>}
        <div className={inWorkspace ? styles.titleRow : undefined}>
          <h1 id="public-records-title">{profileId && pageData?.profiles[0] ? `${pageData.profiles[0].displayName}의 장면` : "함께 보는 영화 기록"}</h1>
        </div>
        <p>공개로 설정된 별점과 감상을 로그인 없이 읽어보세요.</p>
      </div>
      <Link href="/login" prefetch={false}>로그인하고 기록 남기기 ↗</Link>
    </div>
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
    {pageData && <><div className={styles.people}>{!profileId && pageData.profiles.map(profile => <Link className={styles.person} href={`/people/${encodeURIComponent(profile.id)}`} key={profile.id}><strong>{profile.displayName}</strong><span>평가 {profile.ratedCount}편 · 리뷰 {profile.reviewCount}개</span></Link>)}</div>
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
      isLoading={reservePageHeight && !pageError}
    />
  </section>;
}
