import Link from "next/link";
import styles from "./policy-links.module.css";

export type PolicyName = "terms" | "privacy";

export function PolicyLinks({ currentPolicy }: { currentPolicy?: PolicyName }) {
  return (
    <nav
      className={styles.links}
      aria-label={currentPolicy ? "정책 문서 선택" : "서비스 정책"}
    >
      <Link
        href="/terms"
        prefetch={false}
        aria-current={currentPolicy === "terms" ? "page" : undefined}
      >
        이용약관
      </Link>
      <Link
        href="/privacy"
        className={styles.privacy}
        prefetch={false}
        aria-current={currentPolicy === "privacy" ? "page" : undefined}
      >
        개인정보 처리방침
      </Link>
    </nav>
  );
}
