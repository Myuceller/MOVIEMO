import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveMovie, PersonalArchive } from "@moviemo/types";
import { defaultBoard, defaultListContainsGuestDraft, listContent, makeDraft, makeGuestTier, removeRank, reorder } from "../src/list-model";
import { filmImagePages } from "../src/list-sharing";
import { createTransferredTier } from "../src/list-tier-transfer";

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

test("첫 인계는 기본 표, 기존 기본 표가 있으면 일반 새 표로 저장하고 동시 생성 충돌은 구분한다", async context => {
  const content = defaultBoard({ catalog: [], watchlist: [], logs: [] });
  const origin = "https://example.test";
  const key = "4383f096-372c-478c-b0af-67554f3f326e";
  let existing = false;
  let race = false;
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    const path = url.slice(origin.length);
    requests.push(path);
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer member");
    if (path === "/api/tier-lists?summary=1") return Response.json([{ isDefault: existing }]);
    assert.equal(options.method, "POST");
    assert.equal(new Headers(options.headers).get("Idempotency-Key"), key);
    assert.deepEqual(JSON.parse(String(options.body)), content);
    const saved = { ...content, isDefault: path.endsWith("/default"), title: race ? "다른 표" : content.title };
    return Response.json(saved);
  });
  assert.equal((await createTransferredTier(origin, "member", content, key))?.isDefault, true);
  existing = true;
  assert.equal((await createTransferredTier(origin, "member", content, key))?.isDefault, false);
  existing = false;
  race = true;
  assert.equal(await createTransferredTier(origin, "member", content, key), null);
  assert.deepEqual(requests, [
    "/api/tier-lists?summary=1", "/api/tier-lists/default",
    "/api/tier-lists?summary=1", "/api/tier-lists",
    "/api/tier-lists?summary=1", "/api/tier-lists/default",
  ]);
});

test("다른 기기가 먼저 만든 기본 표에 초안이 빠졌거나 등급이 다르면 저장 완료로 처리하지 않는다", () => {
  const draft = makeDraft();
  draft.title = " 내 영화 ";
  draft.items = [{ movie, note: "", rankId: null }];
  const saved = {
    ...draft, title: "내 영화", id: "table", isDefault: true, ownerId: "member",
    ownerName: "감독", revision: 1, updatedAt: "",
    items: [...draft.items, { movie: { ...movie, id: "other" }, rankId: "A" }],
  };
  assert.equal(defaultListContainsGuestDraft(saved, draft), true);
  assert.equal(defaultListContainsGuestDraft({ ...saved, items: [] }, draft), false);
  assert.equal(defaultListContainsGuestDraft({ ...saved, items: [{ movie, rankId: "A" }] }, draft), false);
  assert.equal(defaultListContainsGuestDraft({ ...saved, visibility: "public" }, draft), false);
  assert.equal(defaultListContainsGuestDraft({ ...saved, ranks: [] }, draft), false);
});

test("같은 등급의 포스터 순서가 바뀐 기본 표는 다른 기기에서 만든 표로 간주한다", () => {
  const first = { movie, note: "", rankId: "S" };
  const second = { ...first, movie: { ...movie, id: "second" } };
  const extra = { ...first, movie: { ...movie, id: "extra" } };
  const draft = { ...makeDraft(), title: "두 편", items: [first, second] };
  const saved = {
    ...draft, id: "table", isDefault: true, ownerId: "member", ownerName: "감독", revision: 1, updatedAt: "",
  };
  assert.equal(defaultListContainsGuestDraft({ ...saved, items: [first, extra, second] }, draft), true);
  assert.equal(defaultListContainsGuestDraft({ ...saved, items: [second, first] }, draft), false);
});

test("짧은 리스트는 한 장으로, 긴 리스트는 포스터와 메모, 원래 번호를 빠뜨리지 않고 분할한다", () => {
  const size = { width: 350, scale: 3, fontScale: 1 };
  const draft = makeDraft();
  draft.items = Array.from({ length: 1000 }, (_, index) => ({
    movie: { ...movie, id: String(index) }, note: index % 5 ? "" : "여운이 긴 영화".repeat(20), rankId: null,
  }));
  const short = { ...draft, items: draft.items.slice(0, 10) };
  assert.deepEqual(filmImagePages(short, size), [{ start: 0, items: short.items }]);
  const pages = filmImagePages(draft, size);
  assert.ok(pages.length > 1);
  assert.deepEqual(pages.flatMap(page => page.items), draft.items);
  for (const page of pages) assert.equal(page.items[0].movie.id, String(page.start));
  assert.ok(filmImagePages(draft, { ...size, fontScale: 1.8 }).length > pages.length);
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
