import { useI18n } from "@moviemo/i18n/client";
import { RefreshCw } from "lucide-react";
import { RecommendationRowsSkeleton } from "./recommendation-layout";
import pageStyles from "./recommendation-page.module.css";
import styles from "./taste-recommendations.module.css";

export const TASTE_RECOMMENDATION_COUNT = 3;

export function TasteRecommendationActions({ onSeeAll, onRefresh }: {
  onSeeAll?: () => void;
  onRefresh?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.actions}>
      <button type="button" className={styles.seeAll} onClick={onSeeAll} disabled={!onSeeAll}>{t("자세히 보기")}</button>
      <button type="button" className={pageStyles.textButton} onClick={onRefresh} disabled={!onRefresh}>
        {t("새로 고르기")} <RefreshCw size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export function TasteRecommendationsSkeleton({ onSeeAll }: { onSeeAll?: () => void }) {
  return (
    <div className={`${pageStyles.page} ${styles.preview}`}>
      <p className={pageStyles.lead} aria-hidden="true"><span className={pageStyles.pendingLine} /></p>
      <RecommendationRowsSkeleton count={TASTE_RECOMMENDATION_COUNT} />
      <TasteRecommendationActions onSeeAll={onSeeAll} />
    </div>
  );
}
