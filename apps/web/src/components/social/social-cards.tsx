"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Star } from "lucide-react";
import type { SocialRecord } from "@moviemo/types";
import avatarStyles from "@/components/profile/user-avatar.module.css";
import styles from "./friends-tab.module.css";

import { SafetyActions } from "./safety-actions";

// The avatar ornament library is only needed once a feed has visible records.
const UserAvatar = dynamic(() => import("@/components/profile/user-avatar").then(module => module.UserAvatar), {
  loading: () => <span className={avatarStyles.avatar} aria-hidden="true" />,
});

export function RecordCard({ record, viewerId, onBlocked, onProfile, onMovie, profileHref, movieHref }: {
  record: SocialRecord; viewerId?: string; onBlocked?: () => void; onProfile?: () => void; onMovie: () => void; profileHref?: string; movieHref?: string }) {
  const { t } = useI18n();
  const [showSpoiler, setShowSpoiler] = useState(false);
  const owner = <><UserAvatar userId={record.userId} name={record.displayName} imageUrl={record.avatarUrl} titleId={record.equippedTitle} /><strong>{record.displayName}</strong><time dateTime={record.createdAt}>{record.createdAt.slice(0, 10).replaceAll("-", ".")}</time></>;
  const poster = <Image src={record.movie.poster} alt="" width={120} height={180} sizes="72px" />;
  return <article className={styles.record}>
    {(profileHref || onProfile || viewerId !== record.userId) && (
      <div className={styles.recordHeader}>
        {profileHref ? (
          <Link href={profileHref} prefetch={false} className={styles.recordOwner}>{owner}</Link>
        ) : onProfile ? (
          <button type="button" className={styles.recordOwner} onClick={onProfile}>{owner}</button>
        ) : null}
        {record.review.trim() ? (
          <SafetyActions
            viewerId={viewerId}
            label={t("{displayName}님의 {title} 기록", { displayName: record.displayName, title: record.movie.title })}
            target={{ targetType: "review", targetUserId: record.userId, targetId: record.id }}
            onBlocked={onBlocked}
          />
        ) : (
          <SafetyActions
            viewerId={viewerId}
            label={t("{displayName} 회원", { displayName: record.displayName })}
            target={{ targetType: "profile", targetUserId: record.userId }}
            onBlocked={onBlocked}
          />
        )}
      </div>
    )}
    <div className={styles.film}>
      {movieHref ? <Link href={movieHref} prefetch={false} aria-label={t("{title} 상세 보기", { title: record.movie.title })}>{poster}</Link> : <button type="button" onClick={onMovie} aria-label={t("{title} 상세 보기", { title: record.movie.title })}>{poster}</button>}
      <div className={styles.recordDetails}>
        {movieHref
          ? <Link href={movieHref} prefetch={false} className={styles.title}>{record.movie.title}</Link>
          : <button type="button" className={styles.title} onClick={onMovie}>{record.movie.title}</button>}
        <small>{record.movie.year ?? t("개봉일 미정")}</small>
        {record.rating !== null && (
          <span className={styles.rating}><Star size={14} aria-hidden="true" />{record.rating.toFixed(1)}</span>
        )}
      </div>
    </div>
    {record.review && (record.spoiler && !showSpoiler ? <button type="button" className={styles.spoiler} onClick={() => setShowSpoiler(true)}>{t("스포일러가 포함된 리뷰 보기")}</button> : <p className={styles.review}>{record.review}</p>)}
  </article>;
}

type PaginationProps = {
  page: number;
  hasNext: boolean;
  onChange: (page: number) => void;
  ariaLabel?: string;
  isLoading?: boolean;
};

export function Pagination({ page, hasNext, onChange, ariaLabel = "친구 목록 페이지", isLoading = false }: PaginationProps) {
  const { t } = useI18n();
  if (page === 1 && !hasNext && !isLoading) return null;
  return <nav className={styles.pagination} aria-label={t(ariaLabel)}>
    <button type="button" aria-label={t("이전 페이지")} disabled={page === 1} onClick={() => onChange(page - 1)}><ChevronLeft size={18} /></button>
    <span aria-live="polite">{page} {" "}{t("페이지")}</span>
    <button type="button" aria-label={t("다음 페이지")} disabled={!hasNext || isLoading} onClick={() => onChange(page + 1)}><ChevronRight size={18} /></button>
  </nav>;
}
