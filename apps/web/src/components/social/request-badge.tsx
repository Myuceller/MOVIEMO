import styles from "@/components/moviemo/workspace-shell.module.css";

export function RequestBadge({ count }: { count: number }) {
  if (count < 1) return null;
  return <span className={styles.requestBadge} aria-hidden="true">{count > 99 ? "99+" : count}</span>;
}
