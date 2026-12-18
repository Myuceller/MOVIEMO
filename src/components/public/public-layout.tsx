import Link from "next/link";
import type { ReactNode } from "react";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import styles from "./public.module.css";

export function PublicHeader() {
  return <header className={styles.header}><Link className={styles.logo} href="/" aria-label="SceneLog 홈"><span aria-hidden="true">▦</span> SceneLog<sup>®</sup></Link>
    <nav aria-label="공개 메뉴"><Link href="/films">영화</Link><Link href="/community">공개 기록</Link><Link prefetch={false} href="/app">둘러보기</Link></nav>
    <Link className={styles.login} prefetch={false} href="/login">로그인 <span aria-hidden="true">↗</span></Link>
  </header>;
}
export function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <strong>SceneLog®</strong>
      <p>COLLECT SCENES. KEEP YOUR POINT OF VIEW.</p>
      <small>This product uses the TMDB API but is not endorsed or certified by TMDB.</small>
      <AnalyticsPreferences />
    </footer>
  );
}
export function PublicLayout({ children }: { children: ReactNode }) { return <><PublicHeader />{children}<PublicFooter /></>; }
