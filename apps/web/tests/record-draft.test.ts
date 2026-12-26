import assert from "node:assert/strict";
import { test } from "node:test";
import { createRecordDraft, hasRecordDraftChanges, mergeRecordDraft, type RecordDraft } from "../src/lib/record-draft";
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

test("저장 충돌 후 작성한 리뷰와 다른 창에서 변경한 별점·관람일을 함께 보존한다", () => {
  const initial = createRecordDraft(original, today);
  const local = { ...initial, review: "작성하던 감상", themes: { story: 4 } };
  const latest = createRecordDraft({
    ...original, watchedOn: today, rating: null, themes: { ...original.themes, visual: 0 },
  }, today);
  const { merged, conflicts } = mergeRecordDraft(initial, local, latest);
  assert.deepEqual(merged, { ...latest, review: local.review, themes: { story: 4, visual: 0 } });
  assert.deepEqual(conflicts, []);
  assert.equal(hasRecordDraftChanges(latest, merged), true);
});

test("다른 창과 같은 항목을 다르게 편집하면 초안에 손대지 않고 비교할 최신 값을 반환한다", () => {
  const initial = createRecordDraft(original, today);
  const local = { ...initial, review: "내 초안", unrated: true, themes: { ost: 0 } };
  const latest = createRecordDraft({ ...original, review: "다른 창", rating: 0, themes: { ost: 0, story: 3 } }, today);
  const { merged, conflicts } = mergeRecordDraft(initial, local, latest);
  assert.deepEqual(merged, local);
  assert.deepEqual(conflicts, [
    { label: "스토리", latestValue: "3.0" },
    { label: "별점", latestValue: "0.0" },
    { label: "리뷰", latestValue: "다른 창" },
  ]);
});

test("양쪽이 같은 값으로 수정한 경우 충돌이나 미저장 변경으로 표시하지 않는다", () => {
  const initial = createRecordDraft(original, today);
  const latest = createRecordDraft({ ...original, spoiler: true, tier: "S", review: "같은 문장" }, today);
  const { merged, conflicts } = mergeRecordDraft(initial, { ...latest }, latest);
  assert.deepEqual(conflicts, []);
  assert.equal(hasRecordDraftChanges(latest, merged), false);
});
