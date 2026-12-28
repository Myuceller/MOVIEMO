"use client";

import { ArrowUpRight, Check, ChevronDown, Trophy } from "lucide-react";
import { useState } from "react";
import type { AwardSeries, DiscoveryListItem, UnlinkedWinner } from "@/types/list-discovery";
import { Modal } from "./ui";
import styles from "./list-discovery.module.css";

interface CategoryProps {
  award: AwardSeries;
  items: DiscoveryListItem[];
  listId: string;
  saved: boolean;
}

export function UnlinkedWinners({ winners }: { winners: UnlinkedWinner[] }) {
  return (
    <details className={styles.unlinkedWinners}>
      <summary>과거 수상작 {winners.length}편 더 보기</summary>
      <p>영화 정보를 확인 중인 작품은 관람률에 포함되지 않아요.</p>
      {winners.map(winner => (
        <a
          key={winner.awardYear + winner.title}
          href={winner.source}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>{winner.awardYear}</span>
          {winner.title}
          <ArrowUpRight size={16} aria-label="출처 보기" />
        </a>
      ))}
    </details>
  );
}

export function AwardCategories({ award, items, listId, saved }: CategoryProps) {
  const [isPickerOpen, setPickerOpen] = useState(false);
  const current = award.categories.find(category => category.id === listId);
  if (!current) return null;

  const firstYear = items.at(-1)?.awardYear;
  const lastYear = items[0]?.awardYear;
  const yearRange = firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`;
  const summary = (
    <span className={styles.awardSummary}>
      수상작 <strong>{items.length}편</strong>
      {firstYear && lastYear && <span>{yearRange}년</span>}
    </span>
  );
  if (award.categories.length === 1) {
    return <div className={styles.byline}>{current.label} {summary}</div>;
  }

  const destination = saved ? "#saved-lists/" : "#lists/";
  const links = award.categories.map(category => {
    const isCurrent = category.id === listId;
    return (
      <a
        key={category.id}
        href={destination + category.id}
        aria-current={isCurrent ? "page" : undefined}
        onClick={() => setPickerOpen(false)}
      >
        {isCurrent && <Check size={16} aria-hidden="true" />}
        {category.label}
        <span>{category.itemCount}편</span>
      </a>
    );
  });

  return (
    <>
      <nav className={styles.categoryBar} aria-label="시상 부문">
        {links}
      </nav>
      {summary}
      <button
        type="button"
        className={styles.categoryTrigger}
        aria-haspopup="dialog"
        aria-expanded={isPickerOpen}
        onClick={() => setPickerOpen(true)}
      >
        <Trophy size={22} aria-hidden="true" />
        <span className={styles.categorySelection}>
          {current.label}
          {summary}
        </span>
        <span className={styles.changeCategory}>부문 변경</span>
        <ChevronDown size={20} aria-hidden="true" />
      </button>
      {isPickerOpen && (
        <Modal title={award.name + " 부문 선택"} onClose={() => setPickerOpen(false)}>
          <nav className={styles.categoryOptions} aria-label="시상 부문">
            {links}
          </nav>
        </Modal>
      )}
    </>
  );
}
