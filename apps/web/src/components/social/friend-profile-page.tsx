"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, LockKeyhole } from "lucide-react";
import { UserAvatar } from "@/components/profile/user-avatar";
import { Modal } from "@/components/moviemo/ui";
import { BackIcon } from "@/components/ui/back-icon";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { ScrollToTopButton } from "@/components/ui/scroll-to-top-button";
import { useSocialResource } from "@/hooks/use-social-resource";
import { findAchievement } from "@/lib/achievements";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { SocialCollection, SocialProfile, SocialRecord, SocialTasteSummary } from "@/types/social";
import { FriendshipActions, useFriendshipAction } from "./friendship-actions";
import { SafetyActions } from "./safety-actions";
import styles from "./friend-profile.module.css";

const RECENT_POSTER_COUNT = 10;
/** The pinned bar's height; the name counts as scrolled away once it slides under the bar. */
const PINNED_BAR_HEIGHT_PX = 56;

function buildProfileQuery(profileId: string, page: number) {
  return new URLSearchParams({ profile: profileId, page: String(page) }).toString();
}

interface FriendProfilePageProps {
  userId: string;
  profileId: string;
  onBack: () => void;
  onMovie: (movie: ArchiveMovie) => void;
}

/** True once `target` has scrolled up past the top of the screen (under the pinned bar). */
function useHasScrolledPast(target: RefObject<HTMLElement | null>, isReady: boolean) {
  const [hasScrolledPast, setHasScrolledPast] = useState(false);
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => setHasScrolledPast(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { rootMargin: `-${PINNED_BAR_HEIGHT_PX}px 0px 0px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [target, isReady]);
  return hasScrolledPast;
}

/** A friend's screen: who they are, what their records say about their taste, and their records. */
export function FriendProfilePage({ userId, profileId, onBack, onMovie }: FriendProfilePageProps) {
  const [retryCount, setRetryCount] = useState(0);
  const { data, loading, error } = useSocialResource<SocialCollection>(userId, buildProfileQuery(profileId, 1), retryCount);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const isNameCollapsed = useHasScrolledPast(nameRef, data !== undefined);

  return <div className={styles.page}>
    {/* Stays at the top while scrolling; the friend's name appears in it once the big header has scrolled away. */}
    <div className={styles.top} data-collapsed={isNameCollapsed}>
      <button type="button" className={styles.back} onClick={onBack}><BackIcon /> 친구</button>
      {data && <span className={styles.pinnedName} aria-hidden="true">
        <UserAvatar userId={data.profile.id} name={data.profile.displayName} imageUrl={data.profile.avatarUrl} titleId={data.profile.equippedTitle} />
        <b>{data.profile.displayName}</b>
      </span>}
      {data?.profile.friendship === "friends" && <FriendMenu userId={userId} profile={data.profile} />}
    </div>
    {loading && <ContentSkeleton variant="profile" label="프로필을 불러오는 중" />}
    {error && <p className={styles.error} role="alert">{error} <button type="button" onClick={() => setRetryCount(count => count + 1)}>다시 시도</button></p>}
    {data && <>
      <ProfileHeader userId={userId} profile={data.profile} nameRef={nameRef} onBlocked={onBack} />
      {data.profile.canViewCollection
        ? <Collection userId={userId} profile={data.profile} collection={data} onMovie={onMovie} onBlocked={onBack} />
        : <HiddenCollection profile={data.profile} />}
    </>}
    <ScrollToTopButton />
  </div>;
}

function ProfileHeader({ userId, profile, nameRef, onBlocked }: { userId: string; profile: SocialProfile; nameRef: RefObject<HTMLHeadingElement | null>; onBlocked: () => void }) {
  const isFriend = profile.friendship === "friends";
  const isSelf = profile.id === userId;
  return <header className={styles.who}>
    <UserAvatar userId={profile.id} name={profile.displayName} size="large" imageUrl={profile.avatarUrl} titleId={profile.equippedTitle} />
    <h1 ref={nameRef}>{profile.displayName}</h1>
    <p className={styles.achievementTitle}>{findAchievement(profile.equippedTitle).title}</p>
    <p className={styles.friendCount}>친구 <b>{profile.friendCount}명</b></p>
    {isFriend && <span className={styles.friendState}><Check size={16} aria-hidden="true" /> 친구</span>}
    {!isFriend && !isSelf && <FriendshipActions key={profile.id} userId={userId} person={profile} />}
    <SafetyActions viewerId={userId} target={{ targetType: "profile", targetUserId: profile.id }}
      label={`${profile.displayName} 회원`} onBlocked={onBlocked} />
  </header>;
}

/** "⋯" menu with the one rarely wanted action: removing this friend. */
function FriendMenu({ userId, profile }: { userId: string; profile: SocialProfile }) {
  const [isOpen, setIsOpen] = useState(false);
  const { busy, error, act } = useFriendshipAction(userId, profile.id);
  const commonGroupNames = profile.commonGroupNames ?? [];

  return <>
    <button type="button" className={styles.menuButton} aria-label="친구 관리" onClick={() => setIsOpen(true)}>⋯</button>
    {isOpen && <Modal title="친구 관리" onClose={() => setIsOpen(false)}>
      <div className={styles.sheet}>
        <p className={styles.confirmText}>{profile.displayName}님을 친구에서 삭제할까요?</p>
        <p className={styles.confirmNote}>삭제하면 서로의 기록을 볼 수 없어요. 다시 친구 요청을 보낼 수 있어요.</p>
        <p className={styles.confirmNote}>
          서로 주고받은 그룹 초대 중 아직 수락하지 않은 초대는 모두 취소돼요.
          {commonGroupNames.length > 0 && <>
            <br />이미 함께 가입한 그룹에는 두 사람 모두 남아요.
            <br /><strong>{commonGroupNames.join(" · ")}</strong>
          </>}
        </p>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => void act("remove").then(() => setIsOpen(false))}>친구 삭제</button>
        <button type="button" className={styles.quietButton} disabled={busy} onClick={() => setIsOpen(false)}>취소</button>
      </div>
    </Modal>}
  </>;
}

function HiddenCollection({ profile }: { profile: SocialProfile }) {
  const message = profile.collectionVisibility === "friends"
    ? "친구에게만 공개된 기록이에요.\n친구가 되면 볼 수 있어요."
    : `${profile.displayName}님은 기록을 공개하지 않았어요.\n별점과 리뷰는 본인만 볼 수 있어요.`;
  return <p className={styles.hidden}>
    <span className={styles.lockIcon}><LockKeyhole size={22} aria-hidden="true" /></span>
    {message}
  </p>;
}

function Collection({ userId, profile, collection, onMovie, onBlocked }: {
  userId: string;
  profile: SocialProfile;
  collection: SocialCollection;
  onMovie: (movie: ArchiveMovie) => void;
  onBlocked: () => void;
}) {
  const [isListOpen, setIsListOpen] = useState(false);
  const { records, taste } = collection;
  return <>
    <dl className={styles.stats}>
      <div><dd>{profile.ratedCount ?? 0}편</dd><dt>평가한 영화</dt></div>
      <div><dd>{profile.reviewCount ?? 0}개</dd><dt>작성한 리뷰</dt></div>
    </dl>
    {taste && <TasteFacts taste={taste} />}
    <section aria-label="기록">
      <div className={styles.sectionHead}>
        <h2>{isListOpen ? "모든 기록" : "최근 기록"}</h2>
        {records.length > 0 && <button type="button" onClick={() => setIsListOpen(open => !open)}>{isListOpen ? "접기" : "전체 보기 ›"}</button>}
      </div>
      {records.length === 0 && <p className={styles.empty}>아직 기록한 영화가 없어요.</p>}
      {!isListOpen && <RecentPosters records={records} onMovie={onMovie} />}
      {isListOpen && <RecordPages userId={userId} profileId={profile.id} page={1} firstPage={collection} onMovie={onMovie} onBlocked={onBlocked} />}
    </section>
  </>;
}

function TasteFacts({ taste }: { taste: SocialTasteSummary }) {
  const facts: { label: string; value: string }[] = [];
  if (taste.favouriteGenres.length > 0) facts.push({ label: "가장 많이 본 장르", value: taste.favouriteGenres.join(" · ") });
  if (taste.averageRating !== null) facts.push({ label: "평균 별점", value: `${taste.averageRating.toFixed(1)}점` });
  if (taste.topRated) facts.push({ label: "가장 높게 준 영화", value: `${taste.topRated.title} · ${taste.topRated.rating.toFixed(1)}점` });
  if (taste.sharedCount !== null) facts.push({ label: "나와 같이 본 영화", value: `${taste.sharedCount}편` });
  if (facts.length === 0) return null;
  return <section aria-label="이 친구의 취향">
    <div className={styles.sectionHead}><h2>이 친구의 취향</h2></div>
    <dl className={styles.facts}>
      {facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
    </dl>
  </section>;
}

function RecentPosters({ records, onMovie }: { records: SocialRecord[]; onMovie: (movie: ArchiveMovie) => void }) {
  if (records.length === 0) return null;
  return <div className={styles.posters}>
    {records.slice(0, RECENT_POSTER_COUNT).map(record => <button
      type="button"
      key={record.id}
      aria-label={`${record.movie.title} ${record.rating === null ? "미평가" : `${record.rating.toFixed(1)}점`}`}
      onClick={() => onMovie(record.movie)}
    >
      <Image src={record.movie.poster} alt="" width={192} height={288} sizes="96px" />
    </button>)}
  </div>;
}

/** One page of records as rows; "더 보기" shows the next page below it. */
function RecordPages({ userId, profileId, page, firstPage, onMovie, onBlocked }: {
  userId: string;
  profileId: string;
  page: number;
  firstPage?: SocialCollection;
  onMovie: (movie: ArchiveMovie) => void;
  onBlocked: () => void;
}) {
  const [isNextOpen, setIsNextOpen] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const resource = useSocialResource<SocialCollection>(userId, firstPage ? null : buildProfileQuery(profileId, page), retryCount);
  const collection = firstPage ?? resource.data;

  return <>
    {resource.error && <p className={styles.error} role="alert">{resource.error} <button type="button" onClick={() => setRetryCount(count => count + 1)}>다시 시도</button></p>}
    {resource.loading && <ContentSkeleton variant="people" count={2} label="기록을 불러오는 중" />}
    {collection && <>
      {collection.records.map(record => <RecordRow key={record.id} viewerId={userId} record={record} onMovie={onMovie} onBlocked={onBlocked} />)}
      {collection.hasNext && !isNextOpen && <button type="button" className={styles.moreButton} onClick={() => setIsNextOpen(true)}>더 보기</button>}
      {collection.hasNext && isNextOpen && <RecordPages userId={userId} profileId={profileId} page={page + 1} onMovie={onMovie} onBlocked={onBlocked} />}
    </>}
  </>;
}

function RecordRow({ viewerId, record, onMovie, onBlocked }: { viewerId: string; record: SocialRecord; onMovie: (movie: ArchiveMovie) => void; onBlocked: () => void }) {
  const [isSpoilerShown, setIsSpoilerShown] = useState(false);
  const hasHiddenReview = record.review !== "" && record.spoiler && !isSpoilerShown;
  return <article className={styles.record}>
    <button type="button" className={styles.recordFilm} onClick={() => onMovie(record.movie)}>
      <Image src={record.movie.poster} alt="" width={112} height={168} sizes="56px" />
      <span>
        <strong>{record.movie.title}</strong>
        <small>{record.movie.year ?? "개봉일 미정"} · <b>{record.rating === null ? "미평가" : `★ ${record.rating.toFixed(1)}`}</b></small>
      </span>
    </button>
    {hasHiddenReview && <button type="button" className={styles.spoiler} onClick={() => setIsSpoilerShown(true)}>스포일러가 포함된 리뷰 보기</button>}
    {record.review !== "" && !hasHiddenReview && <p className={styles.review}>{record.review}</p>}
    <SafetyActions viewerId={viewerId} label={`${record.displayName}님의 ${record.movie.title} 기록`}
      target={{ targetType: "review", targetUserId: record.userId, targetId: record.id }} onBlocked={onBlocked} />
  </article>;
}
