'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Plus, Search } from 'lucide-react';
import { useMovies } from '@/hooks/use-movies';
import { normalizeMovie, type ArchiveMovie } from '@/lib/archive-movies';
import { ContentSkeleton } from '@/components/ui/content-skeleton';
import { groupMovieCategoryLabels, groupMovieCategories, type GroupMovieCategory } from '@/types/group-movie';
import styles from './groups-panel.module.css';

export function GroupMoviePicker({ category, onCategoryChange, isSaving, note, onNoteChange, onSelect }: {
  category: GroupMovieCategory;
  onCategoryChange: (category: GroupMovieCategory) => void;
  isSaving: boolean;
  note: string;
  onNoteChange: (note: string) => void;
  onSelect: (movie: ArchiveMovie, category: GroupMovieCategory) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const { result: searchResult, retry } = useMovies(searchQuery, pageNumber, Boolean(searchQuery));
  const isWaiting = Boolean(searchInput.trim()) && (searchQuery !== searchInput.trim() || !searchResult);

  useEffect(() => {
    const timeout = setTimeout(() => setSearchQuery(searchInput.trim()), 300);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  return <>
    <label className={styles.shareSearch}>
      <Search size={18} aria-hidden="true" />
      <span className="sr-only">공유할 영화 검색</span>
      <input value={searchInput} onChange={event => {
        setSearchInput(event.target.value);
        setPageNumber(1);
      }} placeholder="영화 제목 검색" />
    </label>
    <div className={styles.shareCategoryChoice} role="group" aria-label="영화 공유 종류">
      {groupMovieCategories.map(movieCategory => <button type="button" key={movieCategory}
        aria-pressed={category === movieCategory} onClick={() => onCategoryChange(movieCategory)}>
        {groupMovieCategoryLabels[movieCategory]}
      </button>)}
    </div>
    <details className={styles.shareNote}>
      <summary>＋ 한마디 남기기</summary>
      <label>
        <span className="sr-only">친구들에게 남길 한마디</span>
        <input value={note} maxLength={200} onChange={event => onNoteChange(event.target.value)}
          placeholder="친구들에게 전하고 싶은 말" />
      </label>
    </details>
    {isWaiting && <ContentSkeleton variant="rows" count={3} label="영화를 검색하는 중" />}
    {!isWaiting && searchInput.trim() && searchResult?.status === 'error' && <p role="alert">
      {searchResult.message} <button type="button" onClick={retry}>다시 시도</button>
    </p>}
    {!isWaiting && searchInput.trim() && searchResult?.status === 'success' && <>
      <div className={styles.results}>
        {searchResult.data.data.map(movie => <button type="button" className={styles.movieSearchResult} key={movie.id} disabled={isSaving}
          onClick={() => onSelect(normalizeMovie(movie), category)}>
          <Image src={movie.poster || '/images/poster-placeholder.svg'} alt="" width={40} height={60} sizes="40px" />
          <span className={styles.movieSearchText}>
            <strong>{movie.title}</strong>
            <small>{movie.year ?? '개봉일 미정'}</small>
          </span>
          <Plus size={18} aria-hidden="true" className={styles.movieSearchAdd} />
        </button>)}
        {searchResult.data.data.length === 0 && <p>검색 결과가 없어요.</p>}
      </div>
      {searchResult.data.pagination.totalPages > 1 && <div className={styles.row}>
        <button type="button" disabled={pageNumber === 1} onClick={() => setPageNumber(page => page - 1)}>이전</button>
        <span>{pageNumber} 페이지</span>
        <button type="button" disabled={pageNumber >= searchResult.data.pagination.totalPages}
          onClick={() => setPageNumber(page => page + 1)}>다음</button>
      </div>}
    </>}
  </>;
}
