import type { Translator } from "@moviemo/i18n";
import type { ArchiveLog, PersonalArchive, RecordDelete, RecordDeleteResponse } from "@moviemo/types";

// 같은 날 여러 번 봐도 확인창에서 구분한다. 삭제 대상은 항상 회차 번호가 아닌 기록 ID로 정한다.
export function getRecordDeletionDetails(history: ArchiveLog[], entry: ArchiveLog, t: Translator) {
  const ordered = [...history].sort((left, right) => {
    const byDate = (left.watchedOn || left.createdAt).localeCompare(right.watchedOn || right.createdAt);
    return byDate || left.createdAt.localeCompare(right.createdAt);
  });
  const number = ordered.findIndex(log => log.id === entry.id) + 1;
  const viewing = number > 0 ? t("{number}회차", { number }) : null;
  const date = entry.watchedOn || t("관람일 미정");
  const rating = entry.rating === null ? t("미평가") : "★ " + entry.rating.toFixed(1);
  return {
    summary: [viewing, date, rating].filter(Boolean).join(" · "),
    description: history.length > 1
      ? t("이 회차의 별점과 감상, 세부 평가가 삭제돼요. 다른 회차는 그대로 남아요.")
      : t("별점과 감상, 세부 평가가 삭제되고 내가 본 영화에서 빠져요."),
  };
}

export function matchesRecordDeletion(request: RecordDelete, result: RecordDeleteResponse) {
  return result?.logId === request.logId
    && result.movieId === request.movieId
    && result.revision === request.revision + 1
    && typeof result.removedMovie === "boolean";
}

// 웹 작업 공간과 앱의 JSON 내보내기는 동일한 버전과 영화·관람·찜 구조를 사용한다.
export function personalArchiveState(userId: string, archive: PersonalArchive) {
  return {
    version: 1 as const,
    userId,
    logs: archive.logs.map(log => ({ ...log, userId })),
    watchlist: archive.watchlist.map(movieId => ({ movieId, userId })),
    catalog: archive.catalog,
    friends: [],
    recommendations: [],
    groups: [],
    comments: [],
  };
}
