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
  const [year, monthLabel] = month.split("-");
  const monthNumber = Number(monthLabel);
  return (
    <section className={styles.pageSection} aria-busy={!actions}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>02 / DAYS IN FILM</p>
          <h1>달력에 남은 <em>장면들.</em></h1>
          <p>본 날짜에 포스터를 붙이고, 그날의 감상을 꺼내보세요.</p>
        </div>
        <button className={styles.blackButton} disabled={!actions} onClick={actions?.addRecord}>
          <Plus size={17} />관람 기록
        </button>
      </div>
      <div className={styles.calendarHeading}>
        <div className={styles.monthTitle}>
          <strong>{monthLabel}</strong><span>{year}<br />MY FILM DIARY</span>
        </div>
        <div className={styles.monthActions}>
          <span>{monthNumber}월 {actions?.recordCount ?? "…"}회 관람</span>
          <button aria-label="이전 달" className={styles.iconButton} disabled={!actions}
            onClick={() => actions?.shiftMonth(-1)}>
            <ChevronLeft size={20} />
          </button>
          <button className={styles.outlineButton} disabled={!actions} onClick={actions?.showCurrentMonth}>이번 달</button>
          <button aria-label="다음 달" className={styles.iconButton} disabled={!actions}
            onClick={() => actions?.shiftMonth(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      {children}
      {actions && actions.recordCount > 0 && (
        <button type="button" className={styles.saveMonthButton} onClick={actions.saveCalendar}>
          <ImageDown size={17} aria-hidden="true" />{monthNumber}월 달력 이미지로 저장
        </button>
      )}
      <p className={styles.helper}>날짜를 눌러 기록을 보거나 대표 포스터를 선택하세요. 관람일이 없는 영화는 컬렉션에 보관돼요.</p>
    </section>
  );
}
