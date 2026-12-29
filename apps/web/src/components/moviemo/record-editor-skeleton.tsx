import { useI18n } from "@moviemo/i18n/client";
import { Star } from "lucide-react";
import { ModalFooter } from "./ui";
import design from "./record-design.module.css";
import rating from "./precision-rating.module.css";
import styles from "./moviemo.module.css";

export function RecordEditorSkeleton() {
  const { t } = useI18n();
  return (
    <div role="status">
      <ModalFooter>
        <div aria-hidden="true" className={design.pendingSubmit} />
      </ModalFooter>
      <span className="sr-only">{t("영화 상세를 불러오는 중")}</span>
      <div inert aria-hidden="true">
        <div className={styles.tabs}>
          <button type="button" disabled className={styles.activeTab}>{t("나의 기록")}</button>
        </div>
        <div className={styles.recordForm}>
          <div className={design.ratingHeading}>
            <div className={design.ratingTitle}>
              <h3>{t("이 영화, 어땠나요?")}</h3>
              <div className={design.statusBadges}>
                <span className={design.statusBadge}>{t("관람 여부")}</span>
                <span className={design.statusBadge}>{t("평가 여부")}</span>
              </div>
            </div>
            <span className={design.later}>{t("별점은 나중에")}<i /></span>
          </div>
          <div className={rating.control}>
            <div className={rating.readout}><span className={rating.pendingScore} /></div>
            <div className={rating.stars}>
              {[1, 2, 3, 4, 5].map(star => (
                <span className={rating.star} key={star}>
                  <Star className={rating.outline} fill="currentColor" strokeWidth={0} />
                </span>
              ))}
            </div>
            <div className={rating.fine}><button className={rating.zero} disabled>{t("0점")}</button></div>
          </div>
          <div className={design.fields}>
            {[t("관람일"), t("나의 티어")].map(label => (
              <div className={design.field} key={label}>
                <span className={design.fieldLabel}>{label}</span>
                <span className={design.control} />
              </div>
            ))}
          </div>
          <div className={design.field}>
            <span className={design.fieldLabel}>{t("기억하고 싶은 이야기")}</span>
            <span className={design.textarea} />
          </div>
        </div>
      </div>
    </div>
  );
}
