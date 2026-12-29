"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Film, Star, UserRound } from "lucide-react";
import { Modal } from "@/components/moviemo/ui";
import { LoadingRegion, TextPlaceholder } from "@/components/social/social-placeholder";
import shimmer from "@/components/ui/content-skeleton.module.css";
import { normalizeMovie, type ArchiveMovie } from "@/lib/archive-movies";
import type { PersonDetail } from "@/types/person";
import type { PersonSearchResult } from "@/types/search";
import styles from "./person-dialog.module.css";

const PAGE_SIZE = 24;

function FilmographySkeleton() {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t("출연작을 불러오는 중")}>
      <ul className={styles.movies}>
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index}>
            <div className={styles.movie}>
              <span className={styles.poster}><span className={shimmer.block} /></span>
              <span className={styles.movieTitle}><TextPlaceholder width="80%" /></span>
              <span className={styles.meta}>
                <TextPlaceholder width="2.6em" />
                <TextPlaceholder width="3em" />
              </span>
              <span className={styles.character}><TextPlaceholder width="65%" /></span>
            </div>
          </li>
        ))}
      </ul>
    </LoadingRegion>
  );
}

export function PersonDialog({ person, onClose, onMovie }: {
  person: PersonSearchResult;
  onClose: () => void;
  onMovie: (movie: ArchiveMovie) => void;
}) {
  const { locale, t } = useI18n();
  const [retry, setRetry] = useState(0);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [result, setResult] = useState<{ key: string; data?: PersonDetail; error?: string } | null>(null);
  const languageQuery = locale === "en" ? "?language=en" : "";
  const key = `${locale}:${person.id}:${retry}`;
  const current = result?.key === key ? result : null;
  const detail = current?.data;
  const photo = detail ? detail.photo : person.photo;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/people/${person.id}${languageQuery}`, { signal: controller.signal });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || t("출연작을 불러오지 못했어요."));
      if (!controller.signal.aborted) setResult({ key, data: body.data });
    }
    void load().catch(error => {
      if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : t("출연작을 불러오지 못했어요.") });
    });
    return () => controller.abort();
  }, [person.id, key, languageQuery, t]);

  return <Modal title={t("인물 상세")} wide onClose={onClose}>
    <div className={styles.profile}>
      {photo ? <Image className={styles.photo} src={photo} alt="" width={96} height={120} sizes="96px" /> : <span className={styles.photo}><UserRound size={36} aria-hidden="true" /></span>}
      <div><h3>{detail?.name ?? person.name}</h3>{person.originalName !== (detail?.name ?? person.name) && <p>{person.originalName}</p>}<p>{person.department}</p></div>
    </div>
    <div className={styles.heading}><h3>{t("출연 영화")}{detail && <span>{t("{count}편", { count: detail.movies.length })}</span>}</h3><span>{t("최신 개봉순")}</span></div>
    {!current && <FilmographySkeleton />}
    {current?.error && <div className={styles.status} role="alert"><p>{current.error}</p><button type="button" className={styles.more} onClick={() => setRetry(value => value + 1)}>{t("다시 시도")}</button></div>}
    {detail && <>
      {!detail.movies.length && <p className={styles.status}>{t("등록된 출연 영화가 없어요.")}</p>}
      <ul className={styles.movies}>{detail.movies.slice(0, visible).map(movie => <li key={movie.id}>
        <button type="button" className={styles.movie} onClick={() => { onClose(); onMovie(normalizeMovie(movie)); }} aria-label={t("{title} 상세 보기", { title: movie.title })}>
          <span className={styles.poster}>{movie.poster ? <Image src={movie.poster} alt="" fill sizes="(max-width: 600px) 40vw, 180px" /> : <Film size={32} aria-hidden="true" />}</span>
          <span className={styles.movieTitle}>{movie.title}</span>
          <span className={styles.meta}>{movie.year ?? t("개봉일 미정")}{movie.rating !== null && <span className={styles.rating} aria-label={t("TMDB 평점 5점 만점에 {rating}점", { rating: movie.rating })}><Star size={12} fill="currentColor" aria-hidden="true" />{movie.rating.toFixed(1)}</span>}</span>
          <span className={styles.character}>{movie.character}</span>
        </button>
      </li>)}</ul>
      {visible < detail.movies.length && <button type="button" className={styles.more} onClick={() => setVisible(count => count + PAGE_SIZE)}>{t("더 보기 ({visible} / {total})", { visible: Math.min(visible, detail.movies.length), total: detail.movies.length })}</button>}
    </>}
  </Modal>;
}
