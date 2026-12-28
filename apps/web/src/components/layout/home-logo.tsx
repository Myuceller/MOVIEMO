import Link from "next/link";
import { HomeLogoMark } from "./home-logo-mark";
import styles from "./home-logo.module.css";

export function HomeLogo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      prefetch={false}
      className={[styles.logo, className].filter(Boolean).join(" ")}
      aria-label="무비모 홈"
    >
      <HomeLogoMark />
    </Link>
  );
}
