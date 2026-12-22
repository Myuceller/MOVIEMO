import { BookOpen, ChevronLeft, ChevronRight, LibraryBig, List, Plus, SlidersHorizontal } from "lucide-react";
import { Segmented } from "./segmented";
import styles from "./moviemo.module.css";

// 연도별 꾸미기 다이어리는 잠시 숨김. 되살리는 방법: docs/hidden-features.md
const IS_FILM_JOURNAL_VISIBLE = false;
export const collectionTabs = [
  { id: "vhs", label: "기록", icon: List },
  { id: "lists", label: "내 리스트", icon: LibraryBig },
  ...(IS_FILM_JOURNAL_VISIBLE ? [{ id: "diary", label: "다이어리", icon: BookOpen }] : []),
  { id: "tier", label: "티어표 만들기", icon: SlidersHorizontal },
];

interface DiaryControls {
  count: number;
  onRecord: () => void;
  onShift: (offset: number) => void;
  onToday: () => void;
}

export function DiaryHeader({ month, controls }: { month: string; controls?: DiaryControls }) {
  const [year, monthNumber] = month.split("-");
  return <>
    <div className={styles.pageHeading}>
      <div>
        <p className={styles.eyebrow}>02 / DAYS IN FILM</p>
        <h1>달력에 남은 <em>장면들.</em></h1>
        <p>본 날짜에 포스터를 붙이고, 그날의 감상을 꺼내보세요.</p>
      </div>
      <button type="button" className={styles.blackButton} disabled={!controls} onClick={controls?.onRecord}>
        <Plus size={17} />관람 기록
      </button>
    </div>
    <div className={styles.calendarHeading}>
      <div className={styles.monthTitle}>
        <strong>{monthNumber}</strong><span>{year}<br />MY FILM DIARY</span>
      </div>
      <div className={styles.monthActions}>
        <span>{Number(monthNumber)}월 {controls?.count ?? "–"}회 관람</span>
        <button type="button" aria-label="이전 달" className={styles.iconButton} disabled={!controls} onClick={() => controls?.onShift(-1)}>
          <ChevronLeft size={20} />
        </button>
        <button type="button" className={styles.outlineButton} disabled={!controls} onClick={controls?.onToday}>이번 달</button>
        <button type="button" aria-label="다음 달" className={styles.iconButton} disabled={!controls} onClick={() => controls?.onShift(1)}>
          <ChevronRight size={20} />
        </button>
      </div>
    </div>
  </>;
}

export function CollectionHeader({ view, accountName, count, onChange }: {
  view: string;
  accountName?: string;
  count?: number;
  onChange?: (view: string) => void;
}) {
  return <>
    <div className={styles.pageHeading}>
      <div>
        <p className={`${styles.eyebrow} ${styles.collectionOwner}`}>03 / COLLECTED BY {accountName?.toUpperCase() ?? "…"}</p>
        <h1>나의 영화 <em>컬렉션.</em></h1>
        <p>좋아하는 만큼, 나만의 순서로. <span className={styles.collectionCount}>{count ?? "–"}편의 취향이 모였어요.</span></p>
      </div>
    </div>
    <div className={styles.collectionToolbar}>
      <Segmented label="컬렉션 보기" items={collectionTabs} value={view} disabled={!onChange} onChange={id => onChange?.(id)} />
    </div>
  </>;
}
