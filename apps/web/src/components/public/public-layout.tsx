import Link from "next/link";
import type { ReactNode } from "react";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import { PolicyLinks } from "@/components/policies/policy-links";
import "@/app/landing-font.css";
import styles from "./public.module.css";

export function PublicHeader() {
  return (
    <header className={styles.header}>
      <Link className={styles.logo} href="/" prefetch={false} aria-label="무비모 홈">
        <span className={styles.logoMark} aria-hidden="true"><i /><i /><i /><i /></span>
        무비모
      </Link>
      <nav aria-label="공개 메뉴">
        <Link href="/films">영화</Link>
        <Link href="/community">공개 기록</Link>
        <Link prefetch={false} href="/app">둘러보기</Link>
      </nav>
      <Link className={styles.login} prefetch={false} href="/login">
        로그인 <span aria-hidden="true">↗</span>
      </Link>
    </header>
  );
}
export function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <strong>무비모</strong>
      <p>COLLECT SCENES. KEEP YOUR POINT OF VIEW.</p>
      <PolicyLinks />
      <small>This product uses the TMDB API but is not endorsed or certified by TMDB.</small>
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
