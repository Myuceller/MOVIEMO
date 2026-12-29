"use client";

import { useI18n } from "@moviemo/i18n/client";
import { formatMonth } from "./date-labels";
import Image from "next/image";
import { useId } from "react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { getDayCover } from "@/lib/taste-profile";
import { CalendarGrid } from "./calendar-grid";
import type { AccountId, FilmLog } from "@/lib/scene-model";
import styles from "./film-calendar.module.css";

interface CalendarData { logs: FilmLog[]; movies: ArchiveMovie[]; user: AccountId; covers?: Record<string, string> }

export function FilmCalendar({ month, logs, movies, user, covers, onDay }: CalendarData & { month: string; onDay: (day: string) => void }) {
  const { locale, t } = useI18n();
  const calendarId = useId();
  return (
    <CalendarGrid
      month={month}
      renderDay={({ year, monthNumber, day, date, isToday }) => {
        const entries = logs.filter(log => log.userId === user && log.watchedOn === date);
        const cover = getDayCover(logs, user, date, covers?.[date]);
        const movie = movies.find(movie => movie.id === cover?.movieId);
        const descriptionId = `${calendarId}-${date}`;
        return <button key={date} className={`${styles.day} ${movie ? styles.hasPoster : ""} ${isToday ? styles.today : ""}`} aria-current={isToday ? "date" : undefined} aria-describedby={descriptionId} onClick={() => onDay(date)}>
          <span id={descriptionId} hidden>{t("{year}년 {month}월 {day}일, {count}편 기록", { year, month: formatMonth(monthNumber, locale), day, count: entries.length })}</span>
          {movie && <span className={styles.poster}><Image src={movie.poster} alt="" fill sizes="(max-width: 600px) 14vw, 180px" /><span className={styles.shade} /></span>}
          <span className={styles.number}>{day}</span>
          {entries.length > 1 && <span className={styles.more}>+{entries.length - 1}</span>}
          {movie && cover && <><span className={styles.caption}><strong>{movie.title}</strong><span><i className={styles.star}>★</i> {cover.rating?.toFixed(1) ?? "—"}</span></span><span aria-hidden="true" className={styles.tooltip}><strong>{movie.title} <span>★ {cover.rating?.toFixed(1) ?? t("미평가")}</span></strong><span>{cover.review || t("이날의 기록을 열어보세요.")}</span>{entries.length > 1 && <small>{t("총 {count}편 · 눌러서 대표 포스터 변경", { count: entries.length })}</small>}</span></>}
        </button>;
      }}
    />
  );
}

export function DayRecords({ date, logs, movies, user, covers, onCover, onOpen }: CalendarData & {
  date: string; onCover: (logId: string) => void; onOpen: (movie: ArchiveMovie, log: FilmLog) => void;
}) {
  const { t } = useI18n();
  const entries = logs.filter(log => log.userId === user && log.watchedOn === date);
  const cover = getDayCover(logs, user, date, covers?.[date]);
  return <div className={styles.records}>
    {entries.length > 1 && <p className={styles.helper}>{t("달력에 보여줄 대표 포스터를 골라주세요.")}</p>}
    <fieldset><legend className="sr-only">{t("이 날짜의 대표 포스터")}</legend>
      {entries.map(log => {
        const movie = movies.find(movie => movie.id === log.movieId);
        if (!movie) return null;
        return <div className={`${styles.record} ${cover?.id === log.id ? styles.chosen : ""}`} data-multi={entries.length > 1 || undefined} key={log.id}>
          <Image src={movie.poster} width={90} height={135} sizes="96px" alt="" />
          <div className={styles.recordInfo}>
            <button className={styles.openRecord} onClick={() => onOpen(movie, log)} aria-label={t("{title} 기록 열기", { title: movie.title })}>{movie.title}</button>
            <div className={styles.ratingLine}><b>★ {log.rating?.toFixed(1) ?? t("미평가")}</b>{entries.length > 1 && <label className={styles.coverChoice}><input type="radio" name="calendar-cover" aria-label={t("{title} 대표 포스터로 설정", { title: movie.title })} checked={cover?.id === log.id} onChange={() => onCover(log.id)} />{cover?.id === log.id ? t("표시중") : t("표시")}</label>}</div>
            <p className={styles.review}>{log.review || t("아직 남긴 리뷰가 없어요.")}</p>
          </div>
        </div>;
      })}
    </fieldset>
  </div>;
}
