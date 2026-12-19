import assert from "node:assert/strict";
import { test } from "node:test";
import { createRecordDraft, hasRecordDraftChanges, type RecordDraft } from "../src/lib/record-draft";
import type { FilmLog } from "../src/lib/scene-model";

const today = "2026-12-09";
const original: FilmLog = {
  id: "rewatch", userId: "viewer", movieId: "film", rating: 4.5,
  watchedOn: "", review: "다시 보고 느낀 점", themes: { ost: 0, story: 4 },
  spoiler: false, createdAt: "2026-12-08T15:00:00Z",
};

test("new and existing records keep their own clean starting values", () => {
  const empty = createRecordDraft(undefined, today);
  assert.equal(empty.watchedOn, today);
  assert.equal(empty.unrated, false);
  assert.equal(hasRecordDraftChanges(empty, createRecordDraft(undefined, today)), false);
  const edited = createRecordDraft({ ...original, rating: null }, today);
  assert.equal(edited.watchedOn, "");
  assert.equal(edited.unrated, true);
  assert.equal(edited.themes.ost, 0);
  assert.equal(createRecordDraft({ ...original, rating: 0 }, today).unrated, false);
});

test("all editable fields count as unsaved, including a zero theme rating", () => {
  const initial = createRecordDraft(original, today);
  const edits: Partial<RecordDraft>[] = [
    { rating: 0 }, { unrated: true }, { watchedOn: today }, { review: "새 문장" },
    { spoiler: true }, { tier: "S" }, { themes: { ...initial.themes, visual: 0 } },
    { themes: { story: 4 } },
  ];
  for (const edit of edits) {
    assert.equal(hasRecordDraftChanges(initial, { ...initial, ...edit }), true, JSON.stringify(edit));
  }
});

test("restoring the original values clears the guard regardless of theme insertion order", () => {
  const initial = createRecordDraft(original, today);
  const reverted = { ...initial, themes: { story: 4, ost: 0 } };
  assert.equal(hasRecordDraftChanges(initial, reverted), false);
  assert.notEqual(initial.themes, original.themes);
});
