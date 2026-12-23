import Link from "next/link";
import styles from "./policy-links.module.css";

export type PolicyName = "terms" | "privacy";

export function PolicyLinks({ currentPolicy }: { currentPolicy?: PolicyName }) {
  return (
    <nav
      className={styles.links}
      aria-label={currentPolicy ? "정책 문서와 문의" : "서비스 정책과 문의"}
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
      <Link href="/support" prefetch={false}>
        문의·신고
      </Link>
    </nav>
  );
}
