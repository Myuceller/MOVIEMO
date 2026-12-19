import styles from "./loading-indicator.module.css";

export function LoadingIndicator({ label = "로딩 중…", compact = false, size = "default" }: {
  label?: string;
  compact?: boolean;
  size?: "default" | "small";
}) {
  return <span className={`${styles.loading} ${compact ? styles.compact : ""}`} data-size={size} role="status">
    <span className={styles.spinner} aria-hidden="true" />
    <span className={compact ? "sr-only" : undefined}>{label}</span>
  </span>;
}
