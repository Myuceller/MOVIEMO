"use client";

import { useI18n } from "@moviemo/i18n/client";
import { Camera } from "lucide-react";
import shimmer from "@/components/ui/content-skeleton.module.css";
import styles from "./social-settings.module.css";

export function AvatarEditorSkeleton({ email }: { email?: string }) {
  const { t } = useI18n();
  return (
    <div className={styles.avatarEditor} role="status">
      <span className="sr-only">{t("프로필을 불러오는 중…")}</span>
      <span aria-hidden="true" data-size="preview" className={`${styles.pendingAvatar} ${shimmer.block}`} />
      <div className={styles.identity} aria-hidden="true" inert>
        <div className={styles.nameRow}>
          <strong className={`${styles.pendingName} ${shimmer.block}`} />
          <span className={styles.pendingTitle} />
        </div>
        <p className={styles.email}>{email || t("연결된 이메일 없음")}</p>
        <div className={styles.photoActions}>
          <button type="button" disabled><Camera size={15} />{t("사진 변경")}</button>
          <small>{t("JPG, PNG, WebP · 최대 3MB")}</small>
        </div>
      </div>
    </div>
  );
}
