import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveMovie, PersonalArchive } from "@moviemo/types";
import { defaultBoard, listContent, makeDraft, makeGuestTier, removeRank, reorder } from "../src/list-model";

const movie: ArchiveMovie = {
  id: "51", title: "보관한 영화", year: 2026, originalTitle: "보관한 영화",
  rating: 4, description: "", source: "tmdb", genres: [], poster: "/images/poster-placeholder.svg",
  director: null, runtime: null, detailLoaded: false,
};

test("영화 리스트 메모와 티어표 배치를 서로 다른 API 계약에 맞게 보낸다", () => {
  const draft = makeDraft();
  draft.title = "  내 작품들  ";
  draft.items = [{ movie, note: "다시 볼 영화", rankId: "A" }];
  const base = { title: "내 작품들", visibility: "private" };
  assert.deepEqual(listContent("lists", draft), { ...base, description: "", items: [{ movie, note: "다시 볼 영화" }] });
  assert.deepEqual(listContent("tier-lists", draft), { ...base, ranks: draft.ranks, items: [{ movie, rankId: "A" }] });
  assert.equal(removeRank(draft, "A").items[0].rankId, null);
  assert.equal(draft.items[0].rankId, "A");
  assert.deepEqual(reorder(["A", "B", "C"], 2, -1), ["A", "C", "B"]);
});

test("기본 티어표는 재관람을 한 편으로 집계하고 마지막 수동 등급을 우선한다", () => {
  const log = {
    movieId: movie.id, watchedOn: "", review: "", themes: {}, rating: 5, spoiler: false,
  };
  const archive: PersonalArchive = {
    catalog: [movie], watchlist: [],
    logs: [
      { ...log, id: "one", createdAt: "2026-01-01T00:00:00Z" },
      { ...log, id: "two", createdAt: "2026-01-02T00:00:00Z", rating: 4, tier: "F" },
    ],
  };
  assert.deepEqual(defaultBoard(archive).items, [{ movie, rankId: "F" }]);
});

test("기기 기록으로 만든 티어 초안은 비공개이고 편집 전에는 기존 영화·등급을 유지한다", () => {
  const archive: PersonalArchive = {
    catalog: [movie], watchlist: [],
    logs: [{ movieId: movie.id, watchedOn: "", review: "개인 감상", themes: {}, rating: 4, spoiler: false,
      id: "one", createdAt: "2026-01-01T00:00:00Z", tier: "A" }],
  };
  const draft = makeGuestTier(archive);
  assert.equal(draft.visibility, "private");
  assert.deepEqual(draft.items, [{ movie, rankId: "A", note: "" }]);
  assert.deepEqual(listContent("tier-lists", draft), defaultBoard(archive));
});
