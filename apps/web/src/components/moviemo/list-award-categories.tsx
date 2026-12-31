"use client";

import { useI18n } from "@moviemo/i18n/client";
import { ArrowUpRight, Check, ChevronDown, Trophy } from "lucide-react";
import { useState } from "react";
import { listDetailHref } from "@/lib/list-navigation";
import { followListLink } from "./workspace-navigation";
import type { AwardSeries, DiscoveryListItem, UnlinkedWinner } from "@/types/list-discovery";
import { SlidingGroup } from "@/components/ui/sliding-group";
import { Modal } from "./ui";
import styles from "./list-discovery.module.css";

interface CategoryProps {
  award: AwardSeries;
  items?: DiscoveryListItem[];
  listId: string;
  saved: boolean;
}

export function UnlinkedWinners({ winners }: { winners: UnlinkedWinner[] }) {
  const { t } = useI18n();
  return (
    <details className={styles.unlinkedWinners}>
      <summary>{t("과거 수상작 {count}편 더 보기", { count: winners.length })}</summary>
      <p>{t("영화 정보를 확인 중인 작품은 관람률에 포함되지 않아요.")}</p>
      {winners.map(winner => (
        <a
          key={winner.awardYear + winner.title}
          href={winner.source}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>{winner.awardYear}</span>
          {winner.title}
          <ArrowUpRight size={16} aria-label={t("출처 보기")} />
        </a>
      ))}
    </details>
  );
}

export function AwardCategories({ award, items, listId, saved }: CategoryProps) {
  const { t } = useI18n();
  const [isPickerOpen, setPickerOpen] = useState(false);
  const current = award.categories.find(category => category.id === listId);
  if (!current) return null;

  const firstYear = items?.at(-1)?.awardYear;
  const lastYear = items?.[0]?.awardYear;
  const yearRange = firstYear && lastYear && firstYear !== lastYear
    ? `${firstYear}–${lastYear}`
    : firstYear;
  const summary = (
    <span className={styles.awardSummary}>
      {t("수상작")} <strong>{t("{count}편", { count: items?.length ?? current.itemCount })}</strong>
      {yearRange && <span>{t("{year}년", { year: yearRange })}</span>}
    </span>
  );
  if (award.categories.length === 1) {
    return <div className={styles.byline}>{t(current.label)} {summary}</div>;
  }

  const hasTwoCategories = award.categories.length === 2;
  const links = award.categories.map(category => {
    const isCurrent = category.id === listId;
    return (
      <a
        key={category.id}
        href={listDetailHref({ kind: "award", id: category.id }, saved)}
        aria-current={isCurrent ? "page" : undefined}
        onClick={event => {
          setPickerOpen(false);
          followListLink(event);
        }}
      >
        {isPickerOpen && isCurrent && <Check size={16} aria-hidden="true" />}
        <span>{t(category.label)}</span>
        <span className={styles.categoryCount}>{t("{count}편", { count: category.itemCount })}</span>
      </a>
    );
  });

  return (
    <>
      <SlidingGroup
        as="nav"
        className={hasTwoCategories ? styles.categoryPair : styles.categoryBar}
        label={t("시상 부문")}
        value={listId}
      >
        {links}
      </SlidingGroup>
      {summary}
      {!hasTwoCategories && <button
        type="button"
        className={styles.categoryTrigger}
        aria-haspopup="dialog"
        aria-expanded={isPickerOpen}
        onClick={() => setPickerOpen(true)}
      >
        <Trophy size={22} aria-hidden="true" />
        <span className={styles.categorySelection}>
          {t(current.label)}
          {summary}
        </span>
        <span className={styles.changeCategory}>{t("부문 변경")}</span>
        <ChevronDown size={20} aria-hidden="true" />
      </button>}
      {isPickerOpen && (
        <Modal title={t("{award} 부문 선택", { award: t(award.name) })} onClose={() => setPickerOpen(false)}>
          <nav className={styles.categoryOptions} aria-label={t("시상 부문")}>
            {links}
          </nav>
        </Modal>
      )}
    </>
  );
}
