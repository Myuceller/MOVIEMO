"use client";

import { useI18n } from "@moviemo/i18n/client";
import { Pencil } from "lucide-react";
import { MovieWatchAvailability, WatchAvailabilitySkeleton } from "@/components/movies/movie-watch-availability";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import { ratingToTier, themes, type FilmLog } from "@/lib/scene-model";
import { ModalFooter } from "./ui";
import styles from "./record-view.module.css";

const dotted = (day: string) => day.replaceAll("-", ".");

/** A saved record laid out for reading: the facts at a glance, then the whole review. Editing is a separate step. */
export function RecordView({ movie, entry, history, onSelect, onEdit, onRewatch }: {
  movie: Movie; entry: FilmLog; history: FilmLog[];
  onSelect: (id: string) => void; onEdit: () => void; onRewatch: () => void;
}) {
  const { t } = useI18n();
  const scored = themes.flatMap(theme => {
    const score = entry.themes[theme.key];
    return score === undefined ? [] : [{ ...theme, score }];
  });
  const tier = entry.tier ?? (entry.rating === null ? null : ratingToTier(entry.rating));
  const others = [...history].sort((a, b) => (b.watchedOn || b.createdAt).localeCompare(a.watchedOn || a.createdAt));

  return <div className={styles.view}>
    <div className={styles.columns}>
      <div className={styles.summary}>
        <RecordFilm movie={movie} />
        {movie.source === "tmdb" && <div className={styles.watch}><MovieWatchAvailability key={movie.id} movieId={movie.id} title={movie.title} /></div>}
        <dl className={styles.stats}>
          <div><dt>{t("별점")}</dt><dd className={styles.rating}>{entry.rating === null ? t("나중에") : `★ ${entry.rating.toFixed(1)}`}</dd></div>
          <div><dt>{t("본 날")}</dt><dd>{entry.watchedOn ? <>{dotted(entry.watchedOn.slice(5))}<small>{entry.watchedOn.slice(0, 4)}</small></> : t("미정")}</dd></div>
          <div><dt>{t("티어")}</dt><dd>{tier ?? "—"}</dd></div>
        </dl>
        {scored.length > 0 && <ul className={styles.themes}>
          {scored.map(theme => <li key={theme.key}><span>{t(theme.label)}</span><i aria-hidden="true"><s style={{ width: `${theme.score * 20}%` }} /></i><b>{theme.score.toFixed(1)}</b></li>)}
        </ul>}
      </div>
      <div className={styles.writing}>
        {entry.spoiler && <p className={styles.spoiler}>{t("스포일러가 있는 리뷰")}</p>}
        {entry.review.trim() ? <p className={styles.review}>{entry.review}</p> : <p className={styles.empty}>{t("남긴 감상이 없어요.")}</p>}
        {others.length > 1 && <div className={styles.history}>
          <p>{t("이 영화와의 기록 {count}회", { count: others.length })}</p>
          {others.map(log => <button type="button" key={log.id} aria-current={log.id === entry.id || undefined} onClick={() => onSelect(log.id)}>
            <span>{log.watchedOn ? dotted(log.watchedOn) : t("관람일 미정")}</span><b>{log.rating === null ? t("미평가") : `★ ${log.rating.toFixed(1)}`}</b>
          </button>)}
        </div>}
      </div>
    </div>
    <RecordActions onRewatch={onRewatch} onEdit={onEdit} />
  </div>;
}

function RecordFilm({ movie }: { movie: Movie }) {
  const { t } = useI18n();
  return (
    <div className={styles.film}>
      {/* The original poster URL is also used by the Canvas PNG exporter. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={movie.poster} alt="" />
      <div className={styles.about}>
        <h3>{movie.title}</h3>
        <p>{[movie.year, ...movie.genres.slice(0, 2).map(genre => t(genre))].filter(Boolean).join(" · ")}{movie.director && <><br />{movie.director}</>}</p>
      </div>
    </div>
  );
}

function RecordActions({ onRewatch, onEdit }: { onRewatch?: () => void; onEdit?: () => void }) {
  const { t } = useI18n();
  return (
    <ModalFooter>
      <div className={styles.actions} aria-hidden={!onEdit || undefined}>
        <button type="button" className={styles.rewatch} disabled={!onRewatch} onClick={onRewatch}>{t("재관람 기록")}</button>
        <button type="button" className={styles.edit} disabled={!onEdit} onClick={onEdit}><Pencil size={17} aria-hidden="true" />{t("수정하기")}</button>
      </div>
    </ModalFooter>
  );
}

export function RecordViewSkeleton({ movie }: { movie?: Movie }) {
  const { t } = useI18n();
  return (
    <div className={styles.view} aria-hidden="true" inert>
      <div className={styles.columns}>
        <div className={styles.summary}>
          {movie ? <RecordFilm movie={movie} /> : (
            <div className={styles.film}>
              <span className={styles.pendingPoster} />
              <span className={styles.pendingLine} />
            </div>
          )}
          {(!movie || movie.source === "tmdb") && <div className={styles.watch}><WatchAvailabilitySkeleton /></div>}
          <dl className={styles.stats}>
            {[t("별점"), t("본 날"), t("티어")].map((label, index) => (
              <div key={label}><dt>{label}</dt><dd>…{index === 1 && <small>…</small>}</dd></div>
            ))}
          </dl>
        </div>
        <div className={styles.writing}>
          <span className={styles.pendingLine} />
          <span className={styles.pendingLine} />
        </div>
      </div>
      <RecordActions />
    </div>
  );
}
