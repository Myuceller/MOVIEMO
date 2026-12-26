"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { Plus, Search } from "lucide-react";
import { useMovies } from "@/hooks/use-movies";
import { normalizeMovie, type ArchiveMovie } from "@/lib/archive-movies";
import shimmer from "@/components/ui/content-skeleton.module.css";
import { LoadingRegion, TextPlaceholder } from "./social-placeholder";
import detailStyles from "./group-detail.module.css";
import styles from "./groups-panel.module.css";

const SEARCH_DEBOUNCE_MS = 300;

export function GroupMoviePicker({ isSaving, onSelect }: {
  isSaving: boolean;
  onSelect: (movie: ArchiveMovie) => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const { result: searchResult, retry } = useMovies(searchQuery, pageNumber, Boolean(searchQuery));
  const isWaiting = Boolean(searchInput.trim()) && (searchQuery !== searchInput.trim() || !searchResult);
  const shownResult = !isWaiting && searchInput.trim() ? searchResult : null;

  useEffect(() => {
    const timeout = setTimeout(() => setSearchQuery(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  return <>
    <label className={styles.shareSearch}>
      <Search size={18} aria-hidden="true" />
      <span className="sr-only">영화 검색</span>
      <input value={searchInput} onChange={(event) => {
        setSearchInput(event.target.value);
        setPageNumber(1);
      }} placeholder="영화 제목 검색" />
    </label>
    {isWaiting && (
      <LoadingRegion label="영화를 검색하는 중">
        <div className={styles.results}>
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className={styles.movieSearchResult}>
              <span className={`${shimmer.block} ${styles.movieSearchPoster}`} />
              <span className={styles.movieSearchText}>
                <strong><TextPlaceholder width="8em" /></strong>
                <small><TextPlaceholder width="3em" /></small>
              </span>
              <Plus size={18} aria-hidden="true" className={styles.movieSearchAdd} />
            </div>
          ))}
        </div>
      </LoadingRegion>
    )}
    {shownResult?.status === "error" && <p role="alert">
      {shownResult.message} <button type="button" onClick={retry}>다시 시도</button>
    </p>}
    {shownResult?.status === "success" && <>
      <div className={styles.results}>
        {shownResult.data.data.map((movie) =>
          <button type="button" className={styles.movieSearchResult} key={movie.id} disabled={isSaving}
            onClick={() => onSelect(normalizeMovie(movie))}>
            <Image src={movie.poster || "/images/poster-placeholder.svg"} alt="" width={40} height={60}
              sizes="40px" />
            <span className={styles.movieSearchText}>
              <strong>{movie.title}</strong>
              <small>{movie.year ?? "개봉일 미정"}</small>
            </span>
            <Plus size={18} aria-hidden="true" className={styles.movieSearchAdd} />
          </button>)}
        {shownResult.data.data.length === 0 && <p>검색 결과가 없어요.</p>}
      </div>
      {shownResult.data.pagination.totalPages > 1 && <div className={detailStyles.links}>
        <button type="button" className={detailStyles.link} disabled={pageNumber === 1}
          onClick={() => setPageNumber((page) => page - 1)}>이전</button>
        <span>{pageNumber} 페이지</span>
        <button type="button" className={detailStyles.link}
          disabled={pageNumber >= shownResult.data.pagination.totalPages}
          onClick={() => setPageNumber((page) => page + 1)}>다음</button>
      </div>}
    </>}
  </>;
}
