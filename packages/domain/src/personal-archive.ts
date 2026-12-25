import type { PersonalArchive } from "@moviemo/types";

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
