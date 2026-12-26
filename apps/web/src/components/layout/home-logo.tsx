import Link from "next/link";
import styles from "./home-logo.module.css";

export function HomeLogo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      prefetch={false}
      className={[styles.logo, className].filter(Boolean).join(" ")}
      aria-label="무비모 홈"
    >
      <span className={styles.mark} aria-hidden="true">
        <i /><i /><i /><i />
      </span>
      무비모
    </Link>
  );
}
