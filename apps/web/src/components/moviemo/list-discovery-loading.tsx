import { useI18n } from "@moviemo/i18n/client";
import styles from "./list-discovery-frame.module.css";

export function PreviewPlaceholder() {
  return <div className={styles.previewSpace} aria-hidden="true" />;
}

export function DiscoveryPlaceholder() {
  const { t } = useI18n();
  return (
    <div className={styles.loading} role="status" aria-label={t("영화 리스트를 불러오는 중")}>
      <div className={styles.loadingTitle} />
      <div className={styles.grid}>
        {Array.from({ length: 6 }, (_, index) => <div key={index} className={styles.loadingCard} />)}
      </div>
    </div>
  );
}
