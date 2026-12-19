"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { fetchTierCandidateBatch } from "@/lib/api/tier-candidates";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { TierCandidateGrid } from "./tier-candidate-grid";
import styles from "./film-lists.module.css";

type SelectionProps = {
  selectedIds: ReadonlySet<string>;
  onToggle: (movie: ArchiveMovie) => void;
  onAdd: (movies: ArchiveMovie[]) => void;
};

type CandidateBatch = Awaited<ReturnType<typeof fetchTierCandidateBatch>>;
type CatalogResult = CandidateBatch & {
  requestedPage: number;
  retryCount: number;
  addedMovieCount: number;
  error?: string;
};

const watchedBatchSize = 48;
const prefetchDistancePx = 180;
const noMatchingMovies = "조건에 맞는 영화가 없어요.";

export function TierCatalogResults({
  query,
  year,
  genreId,
  isSearchReady,
  ...selection
}: SelectionProps & {
  query: string;
  year: string;
  genreId?: number;
  isSearchReady: boolean;
}) {
  const [requestedPage, setRequestedPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [result, setResult] = useState<CatalogResult | null>(null);
  const isLoading = !isSearchReady || result?.requestedPage !== requestedPage
    || result?.retryCount !== retryCount;

  useEffect(() => {
    if (!isSearchReady) return;
    const controller = new AbortController();
    fetchTierCandidateBatch(query, requestedPage, { year, genreId }, controller.signal)
      .then(({ movies, nextPage }) => {
        if (controller.signal.aborted) return;
        setResult((previous) => {
          const moviesById = new Map(previous?.movies.map((movie) => [movie.id, movie]));
          for (const movie of movies) {
            if (!moviesById.has(movie.id)) moviesById.set(movie.id, movie);
          }
          return {
            movies: [...moviesById.values()],
            addedMovieCount: moviesById.size - (previous?.movies.length ?? 0),
            nextPage,
            requestedPage,
            retryCount,
          };
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setResult((previous) => ({
          movies: previous?.movies ?? [],
          addedMovieCount: 0,
          nextPage: previous?.nextPage ?? null,
          requestedPage,
          retryCount,
          error: error instanceof Error ? error.message : "영화를 불러오지 못했어요.",
        }));
      });
    return () => controller.abort();
  }, [query, year, genreId, isSearchReady, requestedPage, retryCount]);

  const nextPage = result?.nextPage;
  const error = isLoading ? undefined : result?.error;
  const canLoadNextPage = !!nextPage && !isLoading && !error;
  // A title and genre search can cross many empty pages. Pause when the
  // bounded batch adds nothing so staying near the end cannot scan the catalog.
  const needsSearchContinuation = canLoadNextPage && result?.addedMovieCount === 0;
  const loadNextCatalogPage = useCallback(() => {
    if (nextPage) setRequestedPage(nextPage);
  }, [nextPage]);

  return (
    <CandidateResults
      {...selection}
      movies={isSearchReady ? result?.movies ?? [] : []}
      isLoading={isLoading}
      error={error}
      emptyMessage={noMatchingMovies}
      onLoadNextBatch={canLoadNextPage && !needsSearchContinuation ? loadNextCatalogPage : undefined}
      onContinueSearch={needsSearchContinuation ? loadNextCatalogPage : undefined}
      onRetry={error ? () => setRetryCount((count) => count + 1) : undefined}
    />
  );
}

export function TierWatchedResults({
  movies,
  ...selection
}: SelectionProps & { movies: ArchiveMovie[] }) {
  const [displayLimit, setDisplayLimit] = useState(watchedBatchSize);
  const displayedMovies = useMemo(() => movies.slice(0, displayLimit), [movies, displayLimit]);
  const showNextWatchedBatch = useCallback(() => {
    setDisplayLimit((limit) => limit + watchedBatchSize);
  }, []);

  return (
    <CandidateResults
      {...selection}
      movies={displayedMovies}
      totalMovies={movies.length}
      emptyMessage="조건에 맞는 관람 기록이 없어요."
      onLoadNextBatch={movies.length > displayLimit ? showNextWatchedBatch : undefined}
    />
  );
}

function CandidateResults({
  movies,
  totalMovies = movies.length,
  selectedIds,
  onToggle,
  onAdd,
  isLoading = false,
  emptyMessage,
  error,
  onLoadNextBatch,
  onContinueSearch,
  onRetry,
}: SelectionProps & {
  movies: ArchiveMovie[];
  totalMovies?: number;
  isLoading?: boolean;
  emptyMessage: string;
  error?: string;
  onLoadNextBatch?: () => void;
  onContinueSearch?: () => void;
  onRetry?: () => void;
}) {
  const resultsRef = useRef<HTMLDivElement>(null);
  const loadMarkerRef = useRef<HTMLDivElement>(null);
  const unselectedMovies = useMemo(
    () => movies.filter((movie) => !selectedIds.has(movie.id)),
    [movies, selectedIds],
  );

  useEffect(() => {
    const scrollArea = resultsRef.current;
    const loadMarker = loadMarkerRef.current;
    if (!scrollArea || !loadMarker || !onLoadNextBatch) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      onLoadNextBatch();
    }, {
      root: scrollArea,
      rootMargin: `0px 0px ${prefetchDistancePx}px 0px`,
    });
    observer.observe(loadMarker);
    return () => observer.disconnect();
  }, [movies.length, onLoadNextBatch]);

  return (
    <>
      <div className={styles.resultMeta}>
        <span aria-live="polite">
          {totalMovies > movies.length ? `${totalMovies}편 중 ${movies.length}편 표시` : `${movies.length}편`}
        </span>
        <button
          type="button"
          className={styles.textAction}
          disabled={!unselectedMovies.length}
          onClick={() => onAdd(unselectedMovies)}
        >
          {unselectedMovies.length ? `표시된 ${unselectedMovies.length}편 담기` : "표시된 영화 담기"}
        </button>
      </div>
      <div
        ref={resultsRef}
        className={`${styles.results} ${styles.candidateResults}`}
        role="region"
        aria-label="후보 영화"
        tabIndex={0}
      >
        {movies.length > 0 && (
          <TierCandidateGrid movies={movies} selectedIds={selectedIds} onToggle={onToggle} />
        )}
        {isLoading && !movies.length && (
          <ContentSkeleton variant="posters" count={8} label="영화를 불러오는 중" />
        )}
        {isLoading && movies.length > 0 && (
          <div className={styles.candidateFeedback}>
            <LoadingIndicator size="small" label="영화를 불러오는 중…" />
          </div>
        )}
        {!isLoading && !error && !onContinueSearch && !movies.length && (
          <p className={styles.pickerMessage}>{emptyMessage}</p>
        )}
        {error && (
          <div className={styles.candidateFeedback}>
            <span role="alert">{error}</span>
            <button type="button" onClick={onRetry}>다시 시도</button>
          </div>
        )}
        {onContinueSearch && (
          <div className={styles.candidateFeedback}>
            <button type="button" onClick={onContinueSearch}>조건에 맞는 영화 더 찾기</button>
          </div>
        )}
        {onLoadNextBatch && (
          <div ref={loadMarkerRef} className={styles.candidateLoadMarker} aria-hidden="true" />
        )}
      </div>
    </>
  );
}
