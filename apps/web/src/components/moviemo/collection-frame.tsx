import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { BookOpen, LibraryBig, List, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { Segmented } from "./segmented";
import styles from "./moviemo.module.css";

// 연도별 꾸미기 다이어리는 잠시 숨김. 되살리는 방법: docs/hidden-features.md
const IS_FILM_JOURNAL_VISIBLE = false;
export const collectionTabs = [
  { id: "vhs", label: defineMessage("기록"), icon: List },
  { id: "lists", label: defineMessage("리스트"), icon: LibraryBig },
  ...(IS_FILM_JOURNAL_VISIBLE ? [{ id: "diary", label: defineMessage("다이어리"), icon: BookOpen }] : []),
  { id: "tier", label: defineMessage("티어표 만들기"), icon: SlidersHorizontal },
];

export function CollectionFrame({ view, accountName, count, isGuest, onChange, children }: {
  view: string;
  accountName?: string;
  count?: number;
  isGuest?: boolean;
  onChange?: (view: string) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <section className={styles.pageSection}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>03 / COLLECTED BY {accountName?.toUpperCase() ?? "…"}</p>
          <h1>{t("나의 영화")} <em>{t("컬렉션.")}</em></h1>
          <p>{isGuest
            ? t("본 영화와 리스트를 모으고 나만의 티어표를 만들어 보세요.")
            : t("좋아하는 만큼, 나만의 순서로. {count}편의 취향이 모였어요.", { count: count ?? "…" })}</p>
        </div>
      </div>
      <div className={styles.collectionToolbar}>
        <Segmented label={t("컬렉션 보기")} items={collectionTabs.map(tab => ({ ...tab, label: t(tab.label) }))} value={view}
          disabled={!onChange} onChange={value => onChange?.(value)} />
      </div>
      {children}
    </section>
  );
}
