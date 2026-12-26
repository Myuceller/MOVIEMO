import "server-only";
import { containsProhibitedText } from "@/lib/community-text";
import { ApiError } from "@/server/http/errors";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmListContent } from "@/types/film-list";
import type { TierListContent } from "@/types/tier-list";
import type { GroupAction } from "@/types/group";
import type { SocialRecord } from "@moviemo/types";

function hasFilteredText(value: string) {
  if (containsProhibitedText(value)) return true;
  const phrases = process.env.MODERATION_BLOCKED_PHRASES?.split("|") ?? [];
  const text = value.normalize("NFKC").toLowerCase();
  return phrases.some(phrase => phrase.trim() && text.includes(phrase.trim().normalize("NFKC").toLowerCase()));
}

export function requireShareableText(value: string) {
  if (hasFilteredText(value)) {
    throw new ApiError(400, "CONTENT_FILTERED", "공유할 수 없는 표현이나 반복 링크가 있어요. 내용을 수정해 주세요.");
  }
}

function movieTexts(movie: ArchiveMovie) {
  return [movie.title ?? "", movie.originalTitle ?? "", movie.description ?? "", movie.director ?? "", ...(movie.genres ?? [])];
}

export function requireShareableList(content: FilmListContent | TierListContent) {
  if (content.visibility === "private") return;
  requireShareableText(content.title);
  if ("ranks" in content) {
    for (const rank of content.ranks) requireShareableText(rank.name);
  } else {
    requireShareableText(content.description);
    for (const item of content.items) requireShareableText(item.note);
  }
  for (const { movie } of content.items) movieTexts(movie).forEach(requireShareableText);
}

export function requireShareableGroupAction(action: GroupAction) {
  if (action.action === "create") requireShareableText(action.name);
  if (action.action === "createPoll") requireShareableText(action.title);
  if ("note" in action) requireShareableText(action.note);
  if ("movie" in action) movieTexts(action.movie).forEach(requireShareableText);
}

// 내 보관함의 원본과 백업은 보존한다. 공개 범위를 바꾼 과거 기록에도 같은 규칙을 적용한다.
export function filterSharedRecord(record: SocialRecord): SocialRecord {
  const review = hasFilteredText(record.review) ? "운영 기준에 따라 감상평을 숨겼어요." : record.review;
  const movie = record.movie;
  if (!movieTexts(movie).some(hasFilteredText)) return { ...record, review };
  return {
    ...record, review,
    movie: { ...movie, title: "정보가 숨겨진 영화", originalTitle: "", description: "", director: null, genres: [] },
  };
}
