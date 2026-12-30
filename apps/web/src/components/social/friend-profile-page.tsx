"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, LockKeyhole } from "lucide-react";
import { getProfileTasteFacts } from "@moviemo/domain/social-taste";
import { UserAvatar } from "@/components/profile/user-avatar";
import { Modal } from "@/components/moviemo/ui";
import { BackIcon } from "@/components/ui/back-icon";
import { ProfileRecordsSkeleton, UserProfileSkeleton } from "./user-profile-skeleton";
import { ScrollToTopButton } from "@/components/ui/scroll-to-top-button";
import { useSocialResource } from "@/hooks/use-social-resource";
import { findAchievement } from "@/lib/achievements";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { SocialCollection, SocialProfile, SocialRecord } from "@moviemo/types";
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
  const { t } = useI18n();
  const [retryCount, setRetryCount] = useState(0);
  const { data, loading, error } = useSocialResource<SocialCollection>(userId, buildProfileQuery(profileId, 1), retryCount);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const isNameCollapsed = useHasScrolledPast(nameRef, data !== undefined);

  return <div className={styles.page}>
    {/* Stays at the top while scrolling; the friend's name appears in it once the big header has scrolled away. */}
    <div className={styles.top} data-collapsed={isNameCollapsed}>
      <button type="button" className={styles.back} onClick={onBack}><BackIcon /> {" "}{t("친구")}</button>
      {data && <span className={styles.pinnedName} aria-hidden="true">
        <UserAvatar userId={data.profile.id} name={data.profile.displayName} imageUrl={data.profile.avatarUrl} titleId={data.profile.equippedTitle} />
        <b>{data.profile.displayName}</b>
      </span>}
      {data?.profile.friendship === "friends" && <FriendMenu userId={userId} profile={data.profile} />}
    </div>
    {loading && <UserProfileSkeleton />}
    {error && <p className={styles.error} role="alert">{error} <button type="button" onClick={() => setRetryCount(count => count + 1)}>{t("다시 시도")}</button></p>}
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
  const { t } = useI18n();
  const isFriend = profile.friendship === "friends";
  const isSelf = profile.id === userId;
  return <header className={styles.who}>
    <UserAvatar userId={profile.id} name={profile.displayName} size="large" imageUrl={profile.avatarUrl} titleId={profile.equippedTitle} />
    <h1 ref={nameRef}>{profile.displayName}</h1>
    <p className={styles.achievementTitle}>{t(findAchievement(profile.equippedTitle).title)}</p>
    <p className={styles.friendCount}>{t("친구")}{" "}<b>{t("{count}명", { count: profile.friendCount })}</b></p>
    {isFriend && <span className={styles.friendState}><Check size={16} aria-hidden="true" /> {" "}{t("친구")}</span>}
    {!isFriend && !isSelf && <FriendshipActions key={profile.id} userId={userId} person={profile} />}
    <SafetyActions viewerId={userId} target={{ targetType: "profile", targetUserId: profile.id }}
      label={t("{displayName} 회원", { displayName: profile.displayName })} onBlocked={onBlocked} />
  </header>;
}

/** "⋯" menu with the one rarely wanted action: removing this friend. */
function FriendMenu({ userId, profile }: { userId: string; profile: SocialProfile }) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const { busy, error, act } = useFriendshipAction(userId, profile.id);
  const commonGroupNames = profile.commonGroupNames ?? [];

  return <>
    <button type="button" className={styles.menuButton} aria-label={t("친구 관리")} onClick={() => setIsOpen(true)}>⋯</button>
    {isOpen && <Modal title={t("친구 관리")} onClose={() => setIsOpen(false)}>
      <div className={styles.sheet}>
        <p className={styles.confirmText}>{t("{name}님을 친구에서 삭제할까요?", { name: profile.displayName })}</p>
        <p className={styles.confirmNote}>{t("삭제하면 서로의 기록을 볼 수 없어요. 다시 친구 요청을 보낼 수 있어요.")}</p>
        <p className={styles.confirmNote}>
          {t("서로 주고받은 그룹 초대 중 아직 수락하지 않은 초대는 모두 취소돼요.")}
          {commonGroupNames.length > 0 && <>
            <br />{t("이미 함께 가입한 그룹에는 두 사람 모두 남아요.")}
            <br /><strong>{commonGroupNames.join(" · ")}</strong>
          </>}
        </p>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => void act("remove").then(() => setIsOpen(false))}>{t("친구 삭제")}</button>
        <button type="button" className={styles.quietButton} disabled={busy} onClick={() => setIsOpen(false)}>{t("취소")}</button>
      </div>
    </Modal>}
  </>;
}

function HiddenCollection({ profile }: { profile: SocialProfile }) {
  const { t } = useI18n();
  const message = profile.collectionVisibility === "friends"
    ? t("친구에게만 공개된 기록이에요.\n친구가 되면 볼 수 있어요.")
    : t("{displayName}님은 기록을 공개하지 않았어요.\n별점과 리뷰는 본인만 볼 수 있어요.", { displayName: profile.displayName });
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
  const { t } = useI18n();
  const [isListOpen, setIsListOpen] = useState(false);
  const { records } = collection;
  return <>
    {(profile.ratedCount != null || profile.reviewCount != null) && (
      <dl className={styles.stats}>
        {profile.ratedCount != null && (
          <div><dd>{t("{count}편", { count: profile.ratedCount })}</dd><dt>{t("평가한 영화")}</dt></div>
        )}
        {profile.reviewCount != null && (
          <div><dd>{t("{count}개", { count: profile.reviewCount })}</dd><dt>{t("작성한 리뷰")}</dt></div>
        )}
      </dl>
    )}
    <TasteFacts collection={collection} />
    <section aria-label={t("기록")}>
      <div className={styles.sectionHead}>
        <h2>{isListOpen ? t("모든 기록") : t("최근 기록")}</h2>
        {records.length > 0 && <button type="button" onClick={() => setIsListOpen(open => !open)}>{isListOpen ? t("접기") : t("전체 보기 ›")}</button>}
      </div>
      {records.length === 0 && <p className={styles.empty}>{t("아직 기록한 영화가 없어요.")}</p>}
      {!isListOpen && <RecentPosters records={records} onMovie={onMovie} />}
      {isListOpen && <RecordPages userId={userId} profileId={profile.id} page={1} firstPage={collection} onMovie={onMovie} onBlocked={onBlocked} />}
    </section>
  </>;
}

function TasteFacts({ collection }: { collection: SocialCollection }) {
  const { t } = useI18n();
  const facts = getProfileTasteFacts(collection, t);
  if (facts.length === 0) return null;
  return <section aria-label={t("이 친구의 취향")}>
    <div className={styles.sectionHead}><h2>{t("이 친구의 취향")}</h2></div>
    <dl className={styles.facts}>
      {facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
    </dl>
  </section>;
}

function RecentPosters({ records, onMovie }: { records: SocialRecord[]; onMovie: (movie: ArchiveMovie) => void }) {
  const { t } = useI18n();
  if (records.length === 0) return null;
  return <div className={styles.posters}>
    {records.slice(0, RECENT_POSTER_COUNT).map(record => <button
      type="button"
      key={record.id}
      aria-label={record.rating === null
        ? record.movie.title
        : t("{title} · {rating}점", { title: record.movie.title, rating: record.rating.toFixed(1) })}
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
  const { t } = useI18n();
  const [isNextOpen, setIsNextOpen] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const resource = useSocialResource<SocialCollection>(userId, firstPage ? null : buildProfileQuery(profileId, page), retryCount);
  const collection = firstPage ?? resource.data;

  return <>
    {resource.error && <p className={styles.error} role="alert">{resource.error} <button type="button" onClick={() => setRetryCount(count => count + 1)}>{t("다시 시도")}</button></p>}
    {resource.loading && <ProfileRecordsSkeleton />}
    {collection && <>
      {collection.records.map(record => <RecordRow key={record.id} viewerId={userId} record={record} onMovie={onMovie} onBlocked={onBlocked} />)}
      {collection.hasNext && !isNextOpen && <button type="button" className={styles.moreButton} onClick={() => setIsNextOpen(true)}>{t("더 보기")}</button>}
      {collection.hasNext && isNextOpen && <RecordPages userId={userId} profileId={profileId} page={page + 1} onMovie={onMovie} onBlocked={onBlocked} />}
    </>}
  </>;
}

function RecordRow({ viewerId, record, onMovie, onBlocked }: { viewerId: string; record: SocialRecord; onMovie: (movie: ArchiveMovie) => void; onBlocked: () => void }) {
  const { t } = useI18n();
  const [isSpoilerShown, setIsSpoilerShown] = useState(false);
  const hasHiddenReview = record.review !== "" && record.spoiler && !isSpoilerShown;
  return <article className={styles.record}>
    <button type="button" className={styles.recordFilm} onClick={() => onMovie(record.movie)}>
      <Image src={record.movie.poster} alt="" width={112} height={168} sizes="56px" />
      <span>
        <strong>{record.movie.title}</strong>
        <small>
          {record.movie.year ?? t("개봉일 미정")}
          {record.rating !== null && <> · <b>★ {record.rating.toFixed(1)}</b></>}
        </small>
      </span>
    </button>
    {hasHiddenReview && <button type="button" className={styles.spoiler} onClick={() => setIsSpoilerShown(true)}>{t("스포일러가 포함된 리뷰 보기")}</button>}
    {record.review !== "" && !hasHiddenReview && <p className={styles.review}>{record.review}</p>}
    {record.review.trim() && (
      <SafetyActions
        viewerId={viewerId}
        label={t("{displayName}님의 {title} 기록", { displayName: record.displayName, title: record.movie.title })}
        target={{ targetType: "review", targetUserId: record.userId, targetId: record.id }}
        onBlocked={onBlocked}
      />
    )}
  </article>;
}
