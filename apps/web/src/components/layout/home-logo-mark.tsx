"use client";

import { useI18n } from "@moviemo/i18n/client";
import styles from "./home-logo.module.css";

export function HomeLogoMark() {
  const { t } = useI18n();
  return (
    <>
      <span className={styles.mark} aria-hidden="true">
        <i /><i /><i /><i />
      </span>
      {t("무비모")}
    </>
  );
}

// 오류 화면에서는 클라이언트 라우터가 동작하지 않아도 홈으로 돌아갈 수 있어야 한다.
export function RecoveryHomeLogo() {
  const { t } = useI18n();
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href="/" className={styles.logo} aria-label={t("무비모 홈")}>
      <HomeLogoMark />
    </a>
  );
}
