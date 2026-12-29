import { getServerI18n } from "@/lib/i18n-server";
import { LanguagePicker } from "@/components/appearance/language-picker";
import Link from "next/link";
import type { ReactNode } from "react";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import { MovieCredits } from "@/components/layout/movie-credits";
import { PolicyLinks } from "@/components/policies/policy-links";
import "@/app/landing-font.css";
import styles from "./public.module.css";

export async function PublicHeader() {
  const { t } = await getServerI18n();
  return (
    <header className={styles.header}>
      <Link className={styles.logo} href="/" prefetch={false} aria-label={t("무비모 홈")}>
        <span className={styles.logoMark} aria-hidden="true"><i /><i /><i /><i /></span>
        {t("무비모")}
      </Link>
      <nav aria-label={t("공개 메뉴")}>
        <Link href="/films">{t("영화")}</Link>
        <Link href="/community">{t("공개 기록")}</Link>
        <Link prefetch={false} href="/app">{t("둘러보기")}</Link>
      </nav>
      <LanguagePicker />
      <Link className={styles.login} prefetch={false} href="/login">
        {t("로그인")}{" "}<span aria-hidden="true">↗</span>
      </Link>
    </header>
  );
}
export async function PublicFooter() {
  const { t } = await getServerI18n();
  return (
    <footer className={styles.footer}>
      <strong>{t("무비모")}</strong>
      <p>COLLECT SCENES. KEEP YOUR POINT OF VIEW.</p>
      <PolicyLinks />
      <MovieCredits />
      <AnalyticsPreferences />
    </footer>
  );
}
export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.layout}>
      <PublicHeader />
      {children}
      <PublicFooter />
    </div>
  );
}
