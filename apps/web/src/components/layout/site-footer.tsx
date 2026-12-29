"use client";

import { useI18n } from "@moviemo/i18n/client";
import { MovieCredits } from "./movie-credits";
import styles from "./site-layout.module.css";

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className={`container ${styles.footer}`}>
      <div><strong>{t("무비모.")}</strong><p>{t("영화가 끝나도, 우리의 이야기는 계속되니까.")}</p></div>
      <div>
        <small>{t("Made by guma & gamja · TMDB 평점을 5점 만점으로 환산해 표시합니다.")}</small>
        <MovieCredits />
      </div>
    </footer>
  );
}
