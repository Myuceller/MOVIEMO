"use client";

import { useRef, useState } from "react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { useSocialResource } from "@/hooks/use-social-resource";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { SocialList } from "@/types/social";
import { Pagination, RecordCard } from "./social-cards";
import styles from "./friends-tab.module.css";

/** The "소식" page: what friends have recorded lately. */
export function FriendsNews({ userId, onOpenMovie, onOpenProfile, onFindFriends }: {
  userId: string;
  onOpenMovie: (movie: ArchiveMovie) => void;
  onOpenProfile: (profileId: string) => void;
  onFindFriends: () => void;
}) {
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const listTop = useRef<HTMLDivElement>(null);
  const search = new URLSearchParams({ tab: "feed", q: "", page: String(page) }).toString();
  const feed = useSocialResource<SocialList>(userId, search, retryCount);

  function changePage(nextPage: number) {
    setPage(nextPage);
    listTop.current?.focus({ preventScroll: true });
    listTop.current?.scrollIntoView({ block: "start" });
  }

  return <div ref={listTop} className={styles.results} tabIndex={-1}>
    {feed.error && <div className={styles.error} role="alert">{feed.error} <button type="button" onClick={() => setRetryCount(count => count + 1)}>다시 시도</button></div>}
    {feed.loading && <ContentSkeleton variant="records" label="친구 정보를 불러오는 중" />}
    {feed.data && <>
      <div className={styles.recordGrid}>
        {feed.data.records.map(record => (
          <RecordCard key={`${record.userId}:${record.id}`} record={record} onProfile={() => onOpenProfile(record.userId)} onMovie={() => onOpenMovie(record.movie)} />
        ))}
      </div>
      {!feed.data.records.length && (
        <div className={styles.empty}>
          <p>아직 볼 수 있는 친구들의 기록이 없어요.</p>
          <button type="button" onClick={onFindFriends}>친구 찾기</button>
        </div>
      )}
      <Pagination page={page} hasNext={feed.data.hasNext} onChange={changePage} />
    </>}
  </div>;
}
