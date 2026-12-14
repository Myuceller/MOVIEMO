import type { ArchiveMovie } from '@/lib/archive-movies';
export type ListVisibility = 'private' | 'friends' | 'public';
export const listVisibilityLabels: Record<ListVisibility, string> = { private: '나만 보기', friends: '친구만 보기', public: '전체 공개' };
export interface FilmListItem { movie: ArchiveMovie; note: string }
export interface FilmListContent { title: string; description: string; visibility: ListVisibility; items: FilmListItem[] }
export interface FilmList extends FilmListContent { id: string; ownerId: string; ownerName: string; revision: number; updatedAt: string }

export const FILM_LIST_COVER_SIZE = 8;
export const FILM_LIST_POSTER_PAGE_SIZE = 16;

export interface FilmListPoster {
  id: string;
  title: string;
  poster: string;
}

export interface FilmListChoice {
  id: string;
  title: string;
  itemCount: number;
}

export interface FilmListSummary extends FilmListChoice {
  description: string;
  visibility: ListVisibility;
  revision: number;
  posters: FilmListPoster[];
}
