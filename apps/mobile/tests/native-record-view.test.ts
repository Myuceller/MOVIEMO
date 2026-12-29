import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog } from "@moviemo/types";
import { mergeRecordDraft, recordForSave, recordSummary, viewingHistory } from "../src/archive/record-model";

const first: ArchiveLog = {
  id: "first", movieId: "1", watchedOn: "2026-01-10", rating: 4.5, review: "", spoiler: false,
  createdAt: "2026-02-01T10:00:00.000Z", themes: { ost: 4.1 },
};

test("새 기록은 저장 시각을 쓰고 수정은 원래 생성 시각과 ID를 유지한다", () => {
  const submitted = new Date("2026-02-01T12:00:00.000Z");
  const draft = { ...first, createdAt: "", review: "관람 후기" };
  const created = recordForSave(draft, undefined, submitted);
  assert.equal(created.createdAt, submitted.toISOString());
  assert.equal(created.id, first.id);
  assert.deepEqual(recordForSave(draft, first, submitted), { ...first, review: draft.review });
  assert.equal(draft.createdAt, "");
});

test("저장 기록의 자동 티어는 별점에 따르고 수동 티어와 0점 평가를 보존한다", () => {
  assert.equal(recordSummary(first).tier, "S");
  assert.equal(recordSummary({ ...first, rating: null }).tier, null);
  assert.equal(recordSummary({ ...first, rating: 0 }).tier, "D");
  const result = recordSummary({ ...first, tier: "F", themes: { visual: 0 } });
  assert.equal(result.tier, "F");
  assert.deepEqual(result.scored.map(({ key, score }) => [key, score]), [["visual", 0]]);
});

test("재관람 탭은 같은 영화의 각 회차를 관람일 순으로 보여주고 날짜 미정이면 입력일로 정렬한다", () => {
  const second = { ...first, id: "second", watchedOn: "2026-01-20", createdAt: "2026-01-21T00:00:00.000Z" };
  const unknown = { ...first, id: "unknown", watchedOn: "", createdAt: "2026-01-15T00:00:00.000Z" };
  const differentMovie = { ...first, id: "other", movieId: "2" };
  const logs = [first, second, unknown, differentMovie];
  assert.deepEqual(viewingHistory(logs, "1").map(log => log.id), ["second", "unknown", "first"]);
  assert.equal(logs[0], first);
});

test("다른 기기의 관람일과 테마 변경을 받아도 작성한 리뷰와 직접 편집한 테마는 남는다", () => {
  const draft = { ...first, review: "직접 작성", themes: { ost: 2.4 } };
  const latest = { ...first, watchedOn: "2026-01-12", rating: null, themes: { ost: 4.1, visual: 0 } };
  const { merged, conflicts } = mergeRecordDraft(first, draft, latest);
  assert.deepEqual(merged, { ...latest, review: "직접 작성", themes: { ost: 2.4, visual: 0 } });
  assert.deepEqual(conflicts, []);
});

test("같은 필드를 양쪽에서 다르게 편집할 때 최신 값이 비교 목록에 나오고 같은 변경은 충돌로 세지 않는다", () => {
  const draft = { ...first, rating: null, review: "기기 감상", spoiler: true, themes: {} };
  const latest = { ...first, rating: 2.5, review: "다른 감상", spoiler: true, themes: { ost: 1.1 } };
  const { merged, conflicts } = mergeRecordDraft(first, draft, latest);
  assert.deepEqual(merged, draft);
  assert.deepEqual(conflicts.map(conflict => conflict.latestValue), ["1.1", "2.5", "다른 감상"]);
});
