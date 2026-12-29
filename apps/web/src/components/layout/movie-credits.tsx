"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import styles from "./movie-credits.module.css";

// TMDB 공식 로고 Alt short (blue) 원본 https://www.themoviedb.org/about/logos-attribution
export function MovieCredits() {
  const { t } = useI18n();
  return (
    <section className={styles.credits} aria-label={t("영화 정보 출처")}>
      <a href="https://www.themoviedb.org/" rel="noreferrer">
        {t("영화 정보 출처")}
        <Image src="/images/tmdb-alt-short-blue.svg" alt="TMDB" width={77} height={10} unoptimized />
      </a>
      <span lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
    </section>
  );
}
