"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useState, type FormEvent } from "react";
import { Search, X } from "lucide-react";
import { MovieCard } from "@/components/movies/movie-card";
import { LoadingRegion, TextPlaceholder } from "@/components/social/social-placeholder";
import card from "@/components/movies/movie-card.module.css";
import shimmer from "@/components/ui/content-skeleton.module.css";
import { useMovies } from "@/hooks/use-movies";
import styles from "./movie-list.module.css";

function MovieGridSkeleton() {
  const { t } = useI18n();
  return (
    <LoadingRegion label={t("영화를 불러오는 중")}>
      <div className={styles.grid}>
        {Array.from({ length: 12 }, (_, index) => (
          <article key={index} className={card.card}>
            <div className={card.poster}><span className={`${shimmer.block} ${styles.posterFill}`} /></div>
            <div className={card.heading}>
              <h3><TextPlaceholder width="6em" /></h3>
              <span className={card.rating}><TextPlaceholder width="2.5em" /></span>
            </div>
            <p className={card.meta}><TextPlaceholder width="60%" /></p>
            <p className={card.description}>
              <TextPlaceholder width="100%" />
              <TextPlaceholder width="100%" />
              <TextPlaceholder width="68%" />
            </p>
          </article>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function MovieList() {
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const [criteria, setCriteria] = useState({ query: "", page: 1 });
  const { result, retry } = useMovies(criteria.query, criteria.page);
  const loading = result === null;
  const data = result?.status === "success" ? result.data : null;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = input.trim();
    if (query === criteria.query && criteria.page === 1) retry();
    else setCriteria({ query, page: 1 });
  }

  function reset() {
    setInput("");
    setCriteria({ query: "", page: 1 });
  }

  return (
    <section id="movies" className={styles.section} aria-labelledby="movies-title">
      <div className={styles.toolbar}>
        <div>
          <p className={styles.eyebrow}>THE MOVIE SHELF</p>
          <h2 id="movies-title">{t("어떤 영화로 시작할까요?")}</h2>
        </div>
        <form className={styles.search} role="search" onSubmit={search}>
          <Search size={18} aria-hidden="true" />
          <label htmlFor="movie-search" className="sr-only">{t("영화 제목 검색")}</label>
          <input id="movie-search" type="search" placeholder={t("영화 제목 검색")} maxLength={100} value={input} onChange={(event) => setInput(event.target.value)} />
          {(input || criteria.query) && <button type="button" aria-label={t("검색 초기화")} onClick={reset}><X size={16} /></button>}
          <button type="submit" className={styles.searchSubmit}>{t("검색")}</button>
        </form>
      </div>
      <p className={styles.count} role={loading ? undefined : "status"}>
        {loading ? <span className={styles.countPlaceholder} aria-hidden="true" /> : data ? t("{heading} · {count}편", { heading: criteria.query ? t("“{query}” 검색 결과", { query: criteria.query }) : t("TMDB 인기 영화"), count: data.pagination.totalResults }) : t("영화 정보를 불러오지 못했습니다.")}
      </p>
      <div aria-busy={loading}>
        {loading && <MovieGridSkeleton />}
        {result?.status === "error" && (
          <div className={styles.empty} role="alert">
            <h3>{t("영화를 불러올 수 없어요")}</h3>
            <p>{result.message}</p>
            <button type="button" onClick={retry}>{t("다시 시도")}</button>
          </div>
        )}
        {data && (data.data.length > 0 ? (
          <div className={styles.grid}>{data.data.map((movie) => <MovieCard key={movie.id} movie={movie} />)}</div>
        ) : (
          <div className={styles.empty}>
            <Search size={28} aria-hidden="true" />
            <h3>{t("찾는 영화가 없어요")}</h3>
            <p>{t("다른 영화 제목으로 검색해 보세요.")}</p>
            <button type="button" onClick={reset}>{t("인기 영화 보기")}</button>
          </div>
        ))}
      </div>
      {data && data.pagination.totalPages > 1 && (
        <nav className={styles.pagination} aria-label={t("영화 목록 페이지")}>
          <button type="button" disabled={criteria.page <= 1} onClick={() => setCriteria((value) => ({ ...value, page: value.page - 1 }))}>{t("이전")}</button>
          <span>{criteria.page} / {data.pagination.totalPages}</span>
          <button type="button" disabled={criteria.page >= data.pagination.totalPages} onClick={() => setCriteria((value) => ({ ...value, page: value.page + 1 }))}>{t("다음")}</button>
        </nav>
      )}
    </section>
  );
}
