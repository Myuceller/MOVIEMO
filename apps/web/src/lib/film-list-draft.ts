import { z } from "zod";
import type { FilmListContent } from "@/types/film-list";
import { draftMovieSchema } from "./draft-movie-schema";

// 영화를 먼저 담은 초안도 복구해야 하므로 제목은 비어 있을 수 있다.
const newFilmListDraftSchema = z.object({
  title: z.string().max(60),
  description: z.string().max(500),
  visibility: z.enum(["private", "friends", "public"]),
  items: z.array(z.object({ movie: draftMovieSchema, note: z.string().max(200) })),
});

export function hasFilmListDraftChanges(initial: FilmListContent, draft: FilmListContent) {
  if (initial.title !== draft.title || initial.description !== draft.description ||
      initial.visibility !== draft.visibility || initial.items.length !== draft.items.length) {
    return true;
  }
  return initial.items !== draft.items && draft.items.some((item, index) => {
    const original = initial.items[index];
    return item.movie.id !== original.movie.id || item.note !== original.note;
  });
}

function newFilmListDraftKey(userId: string) {
  return `moviemo:new-film-list-draft:${userId}`;
}

export function readNewFilmListDraft(userId: string): FilmListContent | null {
  if (!userId) return null;
  try {
    const stored = sessionStorage.getItem(newFilmListDraftKey(userId));
    if (!stored) return null;
    const parsed = newFilmListDraftSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveNewFilmListDraft(userId: string, draft: FilmListContent) {
  if (!userId) return false;
  try {
    sessionStorage.setItem(newFilmListDraftKey(userId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearNewFilmListDraft(userId: string) {
  if (!userId) return;
  try {
    sessionStorage.removeItem(newFilmListDraftKey(userId));
  } catch {
    // 저장소가 차단돼도 리스트 저장이나 편집창 닫기는 완료한다.
  }
}
