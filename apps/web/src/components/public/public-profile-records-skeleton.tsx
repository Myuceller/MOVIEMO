"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { RecordSkeletons } from "@/components/social/record-skeletons";
import { TextPlaceholder } from "@/components/social/social-placeholder";
import styles from "@/components/social/friends-tab.module.css";

const recordHref = "/app?compose=1#discover";

interface ProfileRecordsHeadingProps {
  profileName?: string;
  viewerId?: string;
  checkingViewer?: boolean;
}

export function ProfileRecordsHeading({ profileName, viewerId, checkingViewer }: ProfileRecordsHeadingProps) {
  const { t } = useI18n();
  return (
    <div className={styles.heading}>
      <div>
        <h1 id="public-records-title">{profileName ? t("{profileName}님의 기록", { profileName }) : t("회원 프로필")}</h1>
      </div>
      <div className={styles.feedActions}>
        {checkingViewer && (
          <span className={styles.feedAction} aria-hidden="true">
            <TextPlaceholder width="9em" />
          </span>
        )}
        {!checkingViewer && (
          <Link className={styles.feedAction} href={viewerId ? recordHref : loginHref(recordHref)} prefetch={false}>
            {viewerId ? t("기록 남기기 ↗") : t("로그인하고 기록 남기기 ↗")}
          </Link>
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

export function PublicProfileSkeleton() {
  const { t } = useI18n();
  return (
    <section className={`${styles.page} public-profile-records`} aria-labelledby="public-records-title">
      <ProfileRecordsHeading checkingViewer />
      <PublicRecordsSkeleton label={t("공개 범위를 확인하는 중")} showProfileActions />
    </section>
  );
}
