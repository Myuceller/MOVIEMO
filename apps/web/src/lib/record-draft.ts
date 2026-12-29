import { getTranslator } from "@moviemo/i18n";
import { themes, type FilmLog, type Tier } from "./scene-model";

export interface RecordDraft {
  rating: number | null;
  unrated: boolean;
  watchedOn: string;
  review: string;
  themes: FilmLog["themes"];
  spoiler: boolean;
  tier: Tier | "";
}

export function createRecordDraft(entry: FilmLog | undefined, initialDate: string): RecordDraft {
  return {
    rating: entry?.rating ?? null,
    unrated: entry?.rating === null,
    watchedOn: entry?.watchedOn ?? initialDate,
    review: entry?.review ?? "",
    themes: { ...entry?.themes },
    spoiler: entry?.spoiler ?? false,
    tier: entry?.tier ?? "",
  };
}

export function hasRecordDraftChanges(initial: RecordDraft, draft: RecordDraft): boolean {
  return initial.rating !== draft.rating
    || initial.unrated !== draft.unrated
    || initial.watchedOn !== draft.watchedOn
    || initial.review !== draft.review
    || initial.spoiler !== draft.spoiler
    || initial.tier !== draft.tier
    || themes.some(({ key }) => initial.themes[key] !== draft.themes[key]);
}

export type RecordConflict = { label: string; latestValue: string };

/** 이 창에서 손대지 않은 항목만 최신 값으로 바꾸고 양쪽이 다르게 수정한 항목은 비교용으로 남긴다. */
export function mergeRecordDraft(
  initial: RecordDraft,
  draft: RecordDraft,
  latest: RecordDraft,
  t = getTranslator("ko"),
) {
  const conflicts: RecordConflict[] = [];
  function mergeField<T>(label: string, original: T, local: T, remote: T, latestValue: string): T {
    if (local === original) return remote;
    if (remote !== original && remote !== local) conflicts.push({ label, latestValue });
    return local;
  }

  const mergedThemes: FilmLog["themes"] = {};
  for (const { key, label } of themes) {
    const latestScore = latest.themes[key];
    const score = mergeField(label, initial.themes[key], draft.themes[key], latestScore, latestScore?.toFixed(1) ?? t("미평가"));
    if (score !== undefined) mergedThemes[key] = score;
  }

  // '별점은 나중에'를 켜도 로컬 슬라이더에는 직전 점수가 남아 있다.
  const ratingChanged = draft.rating !== initial.rating || draft.unrated !== initial.unrated;
  const ratingSource = ratingChanged ? draft : latest;
  if (ratingChanged && latest.rating !== initial.rating && latest.rating !== (draft.unrated ? null : draft.rating)) {
    conflicts.push({ label: "별점", latestValue: latest.rating?.toFixed(1) ?? t("미평가") });
  }
  const merged: RecordDraft = {
    rating: ratingSource.rating,
    unrated: ratingSource.unrated,
    watchedOn: mergeField("관람일", initial.watchedOn, draft.watchedOn, latest.watchedOn, latest.watchedOn || t("미정")),
    review: mergeField("리뷰", initial.review, draft.review, latest.review, latest.review || t("내용 없음")),
    spoiler: mergeField("스포일러", initial.spoiler, draft.spoiler, latest.spoiler, latest.spoiler ? t("있음") : t("없음")),
    tier: mergeField("티어", initial.tier, draft.tier, latest.tier, latest.tier || t("자동 분류")),
    themes: mergedThemes,
  };
  return { merged, conflicts };
}
