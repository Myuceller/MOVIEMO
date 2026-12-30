"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { RecordSkeletons } from "@/components/social/record-skeletons";
import { TextPlaceholder } from "@/components/social/social-placeholder";
import styles from "@/components/social/friends-tab.module.css";

const recordHref = "/app?compose=1#discover";

interface PublicFeedHeadingProps {
  groupHash?: string;
  onRecord?: () => void;
  profileName?: string;
  viewerId?: string;
  checkingViewer?: boolean;
}

export function PublicFeedHeading({ profileName, viewerId, checkingViewer, groupHash, onRecord }: PublicFeedHeadingProps) {
  const { t } = useI18n();
  return (
    <div className={styles.heading}>
      <div>
        <span className={styles.eyebrow}>SCENES WE SHARE</span>
        <h1 id="public-records-title">{profileName ? t("{profileName}의 장면", { profileName }) : t("함께 보는 영화 기록")}</h1>
        <p>{t("공개로 설정된 별점과 감상을 로그인 없이 읽어보세요.")}</p>
      </div>
      <div className={styles.feedActions}>
        {checkingViewer && (
          <span className={styles.feedAction} aria-hidden="true">
            <TextPlaceholder width="9em" />
          </span>
        )}
        {!checkingViewer && onRecord && (
          <button className={styles.feedAction} type="button" onClick={onRecord}>
            {t("로그인하고 기록 남기기 ↗")}
          </button>
        )}
        {!checkingViewer && !onRecord && (
          <Link className={styles.feedAction} href={viewerId ? recordHref : loginHref(recordHref)} prefetch={false}>
            {viewerId ? t("기록 남기기 ↗") : t("로그인하고 기록 남기기 ↗")}
          </Link>
        )}
        {groupHash && !viewerId && (
          <div className={styles.friendLinks}>
            <Link href={loginHref("/app#friends")} prefetch={false}>{t("로그인하고 친구 찾기")}</Link>
            <Link href={loginHref(`/app${groupHash}`)} prefetch={false}>{t("로그인하고 그룹 참여")}</Link>
          </div>
        )}
      </div>
    </div>
  );
}

interface PublicRecordsSkeletonProps {
  label: string;
  showProfileActions?: boolean;
  previousRecordCount?: number;
}

export function PublicRecordsSkeleton({
  label, showProfileActions, previousRecordCount,
}: PublicRecordsSkeletonProps) {
  return (
    <>
      {showProfileActions && (
        <span className={styles.report} aria-hidden="true">
          <TextPlaceholder width="3em" />
        </span>
      )}
      <div className={previousRecordCount ? undefined : styles.recordPreview}>
        <RecordSkeletons count={previousRecordCount || 2} label={label} />
      </div>
    </>
  );
}

export function PublicCommunitySkeleton({ profileId, groupHash }: { profileId?: string; groupHash?: string }) {
  const { t } = useI18n();
  return (
    <section className={`${styles.page} public-community`} aria-labelledby="public-records-title">
      <PublicFeedHeading checkingViewer groupHash={groupHash} />
      <PublicRecordsSkeleton label={t("공개 범위를 확인하는 중")} showProfileActions={!!profileId} />
    </section>
  );
}
