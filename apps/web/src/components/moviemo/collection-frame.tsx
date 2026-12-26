import { BookOpen, LibraryBig, List, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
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

export function CollectionFrame({ view, accountName, count, onChange, children }: {
  view: string;
  accountName?: string;
  count?: number;
  onChange?: (view: string) => void;
  children: ReactNode;
}) {
  return (
    <section className={styles.pageSection}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>03 / COLLECTED BY {accountName?.toUpperCase() ?? "…"}</p>
          <h1>나의 영화 <em>컬렉션.</em></h1>
          <p>좋아하는 만큼, 나만의 순서로. {count ?? "…"}편의 취향이 모였어요.</p>
        </div>
      </div>
      <div className={styles.collectionToolbar}>
        <Segmented label="컬렉션 보기" items={collectionTabs} value={view}
          disabled={!onChange} onChange={value => onChange?.(value)} />
      </div>
      {children}
    </section>
  );
}
