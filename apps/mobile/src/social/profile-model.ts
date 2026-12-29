import { getTranslator } from "@moviemo/i18n";
import {
  achievementCatalogVersion, achievements, findLeadingCandidates, findPollWinner,
  type AchievementCollection, type AchievementProgress,
} from "@moviemo/domain";
import type { ArchiveLog, GroupPoll } from "@moviemo/types";

export const titleFilters = ["전체", "획득", "시작", "누적 관람", "취향", "기록", "꾸준함", "황금"] as const;
export type TitleFilter = typeof titleFilters[number];

// 앱 업데이트가 늦더라도 새 서버의 달성 수를 오래된 목록 크기로 나누지 않는다.
export function hasCurrentCatalog(collection: AchievementCollection) {
  if (collection.catalogVersion !== achievementCatalogVersion || collection.achievements.length !== achievements.length) {
    return false;
  }
  const available = new Set(collection.achievements.map(item => item.id));
  return achievements.every(item => available.has(item.id));
}

export function filterTitles(collection: AchievementCollection, filter: TitleFilter, search: string, t = getTranslator("ko")) {
  const term = search.trim().toLowerCase();
  const progressById = new Map(collection.achievements.map(progress => [progress.id, progress]));
  return achievements.flatMap(title => {
    const progress = progressById.get(title.id);
    if (!progress) return [];
    if (filter === "획득" && !progress.unlockedAt) return [];
    if (filter === "황금" && title.ornament?.metal !== "gold") return [];
    if (filter !== "전체" && filter !== "획득" && filter !== "황금" && filter !== title.category) return [];
    if (term) {
      const original = title.title + " " + title.condition;
      const translated = t(title.title) + " " + t(title.condition);
      if (!original.toLowerCase().includes(term) && !translated.toLowerCase().includes(term)) return [];
    }
    return [{ title, progress }];
  });
}

export function achievementProgressValue(progress: AchievementProgress) {
  return progress.unlockedAt ? progress.target : Math.min(progress.target, Math.max(0, progress.current));
}

// 평가는 영화별 최신 기록, 리뷰는 재관람 때 쓴 글까지 각각 센다.
export function profileRecords(logs: ArchiveLog[]) {
  const newest = [...logs].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const seen = new Set<string>();
  const rated = newest.filter(log => {
    if (seen.has(log.movieId)) return false;
    seen.add(log.movieId);
    return log.rating !== null;
  });
  return { rated, reviews: newest.filter(log => log.review.trim().length > 0) };
}

export function needsMyVote(poll: GroupPoll) {
  return !poll.isClosed && poll.candidates.length > 0 && !poll.candidates.some(candidate => candidate.isMyVote);
}

export function pollStanding(poll: GroupPoll, t = getTranslator("ko")) {
  if (poll.isClosed) {
    const winner = findPollWinner(poll);
    if (winner) return t("결정 · {title}", { title: winner.movie.title });
    if (!poll.candidates.length) return t("후보 없이 끝났어요");
    return poll.voterCount ? t("동점이에요") : t("아무도 투표하지 않았어요");
  }
  // 개표 전에 가려진 득표수를 0표 동점으로 표시하지 않는다.
  if (needsMyVote(poll) || poll.candidates.some(candidate => candidate.voteCount === null)) return null;
  if (!poll.candidates.some(candidate => (candidate.voteCount ?? 0) > 0)) return null;
  const leaders = findLeadingCandidates(poll.candidates);
  return leaders.length === 1 ? t("1등 · {title}", { title: leaders[0].movie.title }) : t("{count}편이 동점", { count: leaders.length });
}
