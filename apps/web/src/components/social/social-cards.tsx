"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Flag, Star } from "lucide-react";
import type { SocialRecord } from "@/types/social";
import avatarStyles from "@/components/profile/user-avatar.module.css";
import styles from "./friends-tab.module.css";

export function ReportLink({ label }: { label: string }) {
  // 신고 화면을 열 때 비공개 감상평이나 회원 식별자를 URL에 싣지 않는다.
  return (
    <a
      className={styles.report}
      href="/support#reports"
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} 신고 방법 (새 창)`}
      title="신고 방법 (새 창)"
    >
      <Flag size={14} aria-hidden="true" /> 신고
    </a>
  );
}

// The avatar ornament library is only needed once a feed has visible records.
const UserAvatar = dynamic(() => import("@/components/profile/user-avatar").then(module => module.UserAvatar), {
  loading: () => <span className={avatarStyles.avatar} aria-hidden="true" />,
});

export function RecordCard({ record, onProfile, onMovie, profileHref, movieHref }: { record: SocialRecord; onProfile?: () => void; onMovie: () => void; profileHref?: string; movieHref?: string }) {
  const [showSpoiler, setShowSpoiler] = useState(false);
  const owner = <><UserAvatar userId={record.userId} name={record.displayName} imageUrl={record.avatarUrl} titleId={record.equippedTitle} /><strong>{record.displayName}</strong><time dateTime={record.createdAt}>{record.createdAt.slice(0, 10).replaceAll("-", ".")}</time></>;
  const poster = <Image src={record.movie.poster} alt="" width={120} height={180} sizes="72px" />;
  return <article className={styles.record}>
    {(profileHref || onProfile) && (
      <div className={styles.recordHeader}>
        {profileHref ? (
          <Link href={profileHref} prefetch={false} className={styles.recordOwner}>{owner}</Link>
        ) : (
          <button type="button" className={styles.recordOwner} onClick={onProfile}>{owner}</button>
        )}
        <ReportLink label={`${record.displayName}님의 ${record.movie.title} 기록`} />
      </div>
    )}
    <div className={styles.film}>
      {movieHref ? <Link href={movieHref} prefetch={false} aria-label={`${record.movie.title} 상세 보기`}>{poster}</Link> : <button type="button" onClick={onMovie} aria-label={`${record.movie.title} 상세 보기`}>{poster}</button>}
      <div>{movieHref ? <Link href={movieHref} prefetch={false} className={styles.title}>{record.movie.title}</Link> : <button type="button" className={styles.title} onClick={onMovie}>{record.movie.title}</button>}<small>{record.movie.year ?? "개봉일 미정"}</small><span className={styles.rating}><Star size={14} aria-hidden="true" />{record.rating === null ? "미평가" : record.rating.toFixed(1)}</span></div>
    </div>
    {record.review && (record.spoiler && !showSpoiler ? <button type="button" className={styles.spoiler} onClick={() => setShowSpoiler(true)}>스포일러가 포함된 리뷰 보기</button> : <p className={styles.review}>{record.review}</p>)}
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
  if (page === 1 && !hasNext && !isLoading) return null;
  return <nav className={styles.pagination} aria-label={ariaLabel}>
    <button type="button" aria-label="이전 페이지" disabled={page === 1} onClick={() => onChange(page - 1)}><ChevronLeft size={18} /></button>
    <span aria-live="polite">{page} 페이지</span>
    <button type="button" aria-label="다음 페이지" disabled={!hasNext || isLoading} onClick={() => onChange(page + 1)}><ChevronRight size={18} /></button>
  </nav>;
}
