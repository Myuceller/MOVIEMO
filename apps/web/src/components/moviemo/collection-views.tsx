"use client";

import { defineMessage } from "@moviemo/i18n";
import guest from "./guest-actions.module.css";
import { useI18n } from "@moviemo/i18n/client";
import { formatMonth } from "./date-labels";
import Image from "next/image";
import { useCallback, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { formatKoreanInteger } from "@/lib/korean-format";
import { getActionScrollBehavior } from "@/lib/scroll-behavior";
import type { AccountId, FilmLog } from "@/lib/scene-model";
import { viewingArchive, type RecordFilter, type ViewingArchiveSort } from "@/lib/collection-insights";
import { Popover } from "./tool-strip";
import { Empty } from "./ui";
import strip from "./tool-strip.module.css";
import styles from "./collection-views.module.css";

const PAGE_SIZES = [10, 20, 50] as const;
const sortNames: Record<ViewingArchiveSort, string> = { watched: defineMessage("본 날짜 순"), record: defineMessage("기록한 순"), rating: defineMessage("별점 높은 순"), count: defineMessage("많이 본 순") };

export function VhsArchive({ movies, logs, user, filter, onShowAll, onOpen, onRewatch, onFirstRecord }: {
  onFirstRecord?: () => void;
  movies: ArchiveMovie[]; logs: FilmLog[]; user: AccountId;
  filter: RecordFilter;
  onShowAll: () => void;
  onOpen: (movie: ArchiveMovie, entry: FilmLog) => void; onRewatch: (movie: ArchiveMovie) => void;
}) {
  const { locale, t } = useI18n();
  const [rewatchedOnly, setRewatchedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sort, setSort] = useState<ViewingArchiveSort>("watched");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [menu, setMenu] = useState<"sort" | "size" | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const resultsRef = useRef<HTMLParagraphElement>(null);
  const items = viewingArchive(movies, logs, user, sort, filter);
  const hasPersonalLogs = logs.some((filmLog) => filmLog.userId === user);
  const rewatched = items.filter(item => item.entries.length > 1).length;
  const term = query.trim().toLocaleLowerCase();
  const visible = items.filter(item => (!rewatchedOnly || item.entries.length > 1) && (!term || [item.movie.title, item.movie.originalTitle, ...item.movie.genres.map(genre => t(genre)), ...item.entries.map(entry => entry.review)].some(text => text.toLocaleLowerCase().includes(term))));

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const pageItems = visible.slice(start, start + pageSize);
  const firstPage = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const pageNumbers = Array.from({ length: Math.min(5, totalPages) }, (_, index) => firstPage + index);
  function resetPage() { setPage(1); setExpanded(null); }
  function changePage(next: number) {
    setPage(Math.max(1, Math.min(next, totalPages)));
    setExpanded(null);
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: "start", behavior: getActionScrollBehavior() });
  }

  // Date sorts are grouped by month under a heading; rating and count sorts stay one flat list.
  const grouped = sort === "watched" || sort === "record";
  const groups: { key: string; label: string; items: typeof visible }[] = [];
  for (const item of pageItems) {
    const day = item.rowDay;
    const key = grouped ? day.slice(0, 7) : "";
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, label: !grouped ? "" : key ? t("{year}년 {month}월", { year: key.slice(0, 4), month: formatMonth(Number(key.slice(5, 7)), locale) }) : t("관람일 미정"), items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }

  return <>
    {filter === "reviews" && (
      <div className={styles.reviewFilter}>
        <strong>{t("작성한 리뷰")}</strong>
        <button type="button" onClick={onShowAll}>{t("전체 기록 보기")}</button>
      </div>
    )}
    <label className={styles.search}><Search size={18} aria-hidden="true" /><input aria-label={t("영화 기록 검색")} value={query} onChange={event => { setQuery(event.target.value); resetPage(); }} placeholder={t("영화 제목, 장르, 감상 검색")} />{query && <button type="button" onClick={() => { setQuery(""); resetPage(); }}>{t("지우기")}</button>}</label>
    <div className={strip.controls}>
      <Popover open={menu === "sort"} onToggle={() => setMenu(current => current === "sort" ? null : "sort")} onClose={closeMenu} label={t("정렬 {sort}", { sort: t(sortNames[sort]) })}
        button={<><span>{t(sortNames[sort])}</span><ChevronDown size={18} aria-hidden="true" /></>}>
        <div className={strip.list}>{(Object.keys(sortNames) as ViewingArchiveSort[]).map(value => <button type="button" key={value} data-current={sort === value || undefined} onClick={() => { setSort(value); resetPage(); closeMenu(); }}>{t(sortNames[value])}{sort === value && <Check size={16} aria-hidden="true" />}</button>)}</div>
      </Popover>
      <button type="button" className={strip.toggle} aria-pressed={rewatchedOnly} onClick={() => { setRewatchedOnly(value => !value); resetPage(); }}>{t("다시 본 영화")} <b>{onFirstRecord ? null : rewatched}</b></button>
      <Popover open={menu === "size"} onToggle={() => setMenu(current => current === "size" ? null : "size")} onClose={closeMenu} label={t("한 페이지에 {count}편씩 보기", { count: pageSize })}
        button={<><span>{t("{count}편씩", { count: pageSize })}</span><ChevronDown size={18} aria-hidden="true" /></>}>
        <div className={strip.list}>{PAGE_SIZES.map(size => <button type="button" key={size} data-current={pageSize === size || undefined} onClick={() => { setPageSize(size); resetPage(); closeMenu(); }}>{t("{count}편씩 보기", { count: size })}{pageSize === size && <Check size={16} aria-hidden="true" />}</button>)}</div>
      </Popover>
    </div>
    {!onFirstRecord && <p ref={resultsRef} tabIndex={-1} className={styles.resultCount} aria-live="polite" aria-atomic="true">
      {visible.length > 0 ? (
        <>
          {t("전체 {count}편 중 {start}–{end}편", {
            count: locale === "ko" ? formatKoreanInteger(visible.length) : visible.length.toLocaleString(locale),
            start: start + 1,
            end: start + pageItems.length,
          })}{" "}
          <span>· {t("{page} / {total} 페이지", { page: currentPage, total: totalPages })}</span>
        </>
      ) : t("전체 {count}편", { count: 0 })}
    </p>}

    {groups.map(group => <section className={styles.group} key={group.key || "all"} data-flat={!group.label || undefined} aria-label={group.label || undefined}>
      {group.label && <h3 className={styles.month}>{group.label}<span>{t("{count}편", { count: group.items.length })}</span></h3>}
      {group.items.map(item => {
        const { movie, entries, rowEntry, rowDay } = item;
        const open = expanded === movie.id;
        return <article className={styles.row} key={movie.id}>
          <div className={styles.day}>{rowDay ? <>{rowDay.slice(8, 10)}<small>{t("{month}월", { month: formatMonth(Number(rowDay.slice(5, 7)), locale) })}</small></> : <>—<small>{t("미정")}</small></>}</div>
          <Image className={styles.poster} src={movie.poster} width={128} height={192} sizes="64px" alt="" />
          <div className={styles.body}>
            <button type="button" className={styles.title} onClick={() => onOpen(movie, rowEntry)}>{movie.title}</button>
            <div className={styles.meta}><b data-empty={rowEntry.rating === null || undefined}>{rowEntry.rating === null ? t("미평가") : `★ ${rowEntry.rating.toFixed(1)}`}</b>
              <button type="button" aria-expanded={open} aria-controls={`log-history-${movie.id}`} onClick={() => setExpanded(open ? null : movie.id)}>{t("{count}회 관람", { count: entries.length })}<ChevronDown size={15} aria-hidden="true" /></button></div>
            {rowEntry.review && <p className={styles.review}>{rowEntry.review}</p>}
            {open && <div className={styles.history} id={`log-history-${movie.id}`}>
              {entries.map(entry => <div className={styles.historyRow} key={entry.id}>
                <time>{entry.watchedOn ? entry.watchedOn.replaceAll("-", ".") : t("관람일 미정")}</time><span>{entry.rating === null ? t("미평가") : `★ ${entry.rating.toFixed(1)}`}</span>
                {entries.length > 1 && entry.review && <p className={entry.spoiler ? styles.spoiler : ""} title={entry.spoiler ? t("가리려면 마우스를 올리세요.") : undefined}>{entry.review}</p>}
                <button type="button" onClick={() => onOpen(movie, entry)}>{t("보기")}</button>
              </div>)}
              <button type="button" className={styles.rewatch} onClick={() => onRewatch(movie)}><Plus size={16} aria-hidden="true" />{t("재관람 기록")}</button>
            </div>}
          </div>
        </article>;
      })}
    </section>)}
    {totalPages > 1 && <nav className={styles.pagination} aria-label={t("컬렉션 페이지")}>
      <button type="button" aria-label={t("이전 페이지")} disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      {pageNumbers.map(number => <button type="button" key={number} aria-label={t("{number}페이지", { number })} aria-current={number === currentPage ? "page" : undefined} onClick={() => changePage(number)}>{number}</button>)}
      <button type="button" aria-label={t("다음 페이지")} disabled={currentPage === totalPages} onClick={() => changePage(currentPage + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </nav>}
    {!visible.length && (filter === "reviews" || hasPersonalLogs) && (
      <p className={styles.empty}>
        {query ? t("제목이나 감상에 일치하는 기록이 없어요.") : rewatchedOnly ? t("아직 다시 본 영화가 없어요.") : t("아직 작성한 리뷰가 없어요.")}
      </p>
    )}
    {onFirstRecord && (
      <div className={`${guest.notice} ${guest.firstRecord}`}>
        <h2>{t("아직 비어 있는 컬렉션")}</h2>
        <p>{t("첫 영화에 별점을 남겨보세요.")}</p>
        <button type="button" className={guest.action} onClick={onFirstRecord}>{t("첫 영화 기록하기")}</button>
      </div>
    )}
    {!onFirstRecord && !hasPersonalLogs && filter === "all" && (
      <Empty headingLevel={2} title={t("아직 비어 있는 컬렉션")}>
        {t("첫 영화에 별점을 남겨보세요.")}
      </Empty>
    )}
  </>;
}
