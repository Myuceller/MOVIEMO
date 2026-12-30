import { useI18n } from "@moviemo/i18n/client";
import type { OwnProfile } from "@moviemo/types";
import styles from "./shared-record-fields.module.css";

type SharedFields = Pick<OwnProfile, "shareRatings" | "shareReviews">;
interface SharedRecordFieldsProps extends SharedFields {
  enabled: boolean;
  disabled?: boolean;
  onChange: (changes: SharedFields) => void;
}

export function SharedRecordFields({ enabled, disabled, shareRatings, shareReviews, onChange }: SharedRecordFieldsProps) {
  const { t } = useI18n();
  return (
    <div className={styles.fields}>
      <label>
        <input type="checkbox" name="shareRatings" disabled={!enabled || disabled} checked={enabled && !!shareRatings}
          onChange={event => onChange({ shareRatings: event.target.checked })} />
        {t("별점 공개")}
      </label>
      <label>
        <input type="checkbox" name="shareReviews" disabled={!enabled || disabled} checked={enabled && !!shareReviews}
          onChange={event => onChange({ shareReviews: event.target.checked })} />
        {t("리뷰 공개")}
      </label>
    </div>
  );
}
