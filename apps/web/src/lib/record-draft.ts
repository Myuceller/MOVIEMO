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
