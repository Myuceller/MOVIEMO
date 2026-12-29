"use client";

import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { Clapperboard } from "lucide-react";
import styles from "./site-layout.module.css";

export function SiteHeader() {
  const { t } = useI18n();
  return (
    <header className={styles.header}>
      <div className={`container ${styles.headerInner}`}>
        <Link href="/" className={styles.logo} aria-label={t("무비모 홈")}>
          <Clapperboard size={25} aria-hidden="true" />
          {t("무비모")}<span>.</span>
        </Link>
        <nav aria-label={t("주 메뉴")}>
          <a href="#movies" className={styles.navLink}>{t("영화 둘러보기")}</a>
        </nav>
      </div>
    </header>
  );
}
