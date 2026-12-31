import { useI18n } from "@moviemo/i18n/client";
import { formatMonth } from "./date-labels";
import { ChevronLeft, ChevronRight, ImageDown, Plus } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./moviemo.module.css";

type DiaryActions = {
  recordCount: number;
  addRecord: () => void;
  shiftMonth: (offset: number) => void;
  showCurrentMonth: () => void;
  saveCalendar: () => void;
};

export function DiaryPage({ month, actions, children }: {
  month: string;
  actions?: DiaryActions;
  children: ReactNode;
}) {
  const { locale, t } = useI18n();
  const [year, monthLabel] = month.split("-");
  const monthNumber = Number(monthLabel);
  return (
    <section className={styles.pageSection} aria-busy={!actions}>
      <div className={styles.pageHeading}>
        <div>
          <h1>{t("일지")}</h1>
        </div>
        <button className={styles.blackButton} disabled={!actions} onClick={actions?.addRecord}>
          <Plus size={17} />{t("관람 기록")}
        </button>
      </div>
      <div className={styles.calendarHeading}>
        <div className={styles.monthTitle}>
          <strong>{monthLabel}</strong><span>{year}<br />MY FILM DIARY</span>
        </div>
        <div className={styles.monthActions}>
          <button aria-label={t("이전 달")} className={styles.iconButton} disabled={!actions}
            onClick={() => actions?.shiftMonth(-1)}>
            <ChevronLeft size={20} />
          </button>
          <button className={styles.outlineButton} disabled={!actions} onClick={actions?.showCurrentMonth}>{t("이번 달")}</button>
          <button aria-label={t("다음 달")} className={styles.iconButton} disabled={!actions}
            onClick={() => actions?.shiftMonth(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      {children}
      {actions && actions.recordCount > 0 && (
        <button type="button" className={styles.saveMonthButton} onClick={actions.saveCalendar}>
          <ImageDown size={17} aria-hidden="true" />{t("{month}월 달력 이미지로 저장", { month: formatMonth(monthNumber, locale) })}
        </button>
      )}
    </section>
  );
}
