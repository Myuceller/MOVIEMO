import { getTranslator } from "@moviemo/i18n";
import { getClientLocale } from "@moviemo/i18n/store";
import { ratingToTier, themes } from "@moviemo/domain";
import type { ArchiveLog } from "@moviemo/types";
import type { ArchiveStore } from "./store";

export function isFirstGuestRecord(
  user: { is_anonymous?: boolean } | undefined,
  beforeSave: ReturnType<ArchiveStore["getSnapshot"]>,
) {
  if (!user?.is_anonymous || beforeSave.revision === null) return false;
  // 발견 화면에서는 logs에 선택한 영화의 기록만 들어간다. 별점이 없는 관람도 한 편으로 센다.
  const watchedCount = beforeSave.overview?.watchedRatings.length ?? beforeSave.archive.logs.length;
  return watchedCount === 0;
}

export function recordForSave(draft: ArchiveLog, original: ArchiveLog | undefined, now = new Date()) {
  return { ...draft, createdAt: original?.createdAt ?? now.toISOString() };
}

export function recordSummary(entry: ArchiveLog) {
  const tier = entry.tier ?? (entry.rating === null ? null : ratingToTier(entry.rating));
  const scored = themes.flatMap(({ key, label }) => {
    const score = entry.themes[key];
    return score === undefined ? [] : [{ key, label, score }];
  });
  return { tier, scored };
}

export function viewingHistory(logs: ArchiveLog[], movieId: string) {
  return logs
    .filter(log => log.movieId === movieId)
    .sort((left, right) => {
      const byDay = (right.watchedOn || right.createdAt).localeCompare(left.watchedOn || left.createdAt);
      return byDay || right.createdAt.localeCompare(left.createdAt);
    });
}

export interface RecordConflict {
  label: string;
  latestValue: string;
}

// 같은 관람 회차에서 손대지 않은 항목만 다른 기기의 값으로 갱신한다.
export function mergeRecordDraft(initial: ArchiveLog, draft: ArchiveLog, latest: ArchiveLog) {
  const t = getTranslator(getClientLocale());
  const conflicts: RecordConflict[] = [];
  function merge<T>(label: string, original: T, local: T, remote: T, latestValue: string): T {
    if (local === original) return remote;
    if (remote !== original && remote !== local) conflicts.push({ label, latestValue });
    return local;
  }

  const scores: ArchiveLog["themes"] = {};
  for (const { key, label } of themes) {
    const value = latest.themes[key];
    const score = merge(t(label), initial.themes[key], draft.themes[key], value, value?.toFixed(1) ?? t("미평가"));
    if (score !== undefined) scores[key] = score;
  }
  const merged: ArchiveLog = {
    ...latest,
    rating: merge(t("별점"), initial.rating, draft.rating, latest.rating, latest.rating?.toFixed(1) ?? t("미평가")),
    watchedOn: merge(t("관람일"), initial.watchedOn, draft.watchedOn, latest.watchedOn, latest.watchedOn || t("미정")),
    review: merge(t("리뷰"), initial.review, draft.review, latest.review, latest.review || t("내용 없음")),
    spoiler: merge(t("스포일러"), initial.spoiler, draft.spoiler, latest.spoiler, latest.spoiler ? t("있음") : t("없음")),
    tier: merge(t("티어"), initial.tier, draft.tier, latest.tier, latest.tier ?? t("자동 분류")),
    themes: scores,
  };
  if (merged.tier === undefined) delete merged.tier;
  return { merged, conflicts };
}
