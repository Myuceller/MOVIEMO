"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import styles from "./policy-links.module.css";

export type PolicyName = "terms" | "privacy";

export function PolicyLinks({ currentPolicy }: { currentPolicy?: PolicyName }) {
  const { t } = useI18n();
  return (
    <nav
      className={styles.links}
      aria-label={currentPolicy ? t("정책 문서와 문의") : t("서비스 정책과 문의")}
    >
      <Link
        href="/terms"
        prefetch={false}
        aria-current={currentPolicy === "terms" ? "page" : undefined}
      >
        {t("이용약관")}
      </Link>
      <Link
        href="/privacy"
        className={styles.privacy}
        prefetch={false}
        aria-current={currentPolicy === "privacy" ? "page" : undefined}
      >
        {t("개인정보 처리방침")}
      </Link>
      <Link href="/support" prefetch={false}>
        {t("문의·신고")}
      </Link>
    </nav>
  );
}
