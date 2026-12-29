"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import styles from "./loading-indicator.module.css";

export function LoadingIndicator({ label = defineMessage("로딩 중…"), compact = false, size = "default" }: {
  label?: string;
  compact?: boolean;
  size?: "default" | "small";
}) {
  const { t } = useI18n();
  return <span className={`${styles.loading} ${compact ? styles.compact : ""}`} data-size={size} role="status">
    <span className={styles.spinner} aria-hidden="true" />
    <span className={compact ? "sr-only" : undefined}>{t(label)}</span>
  </span>;
}
