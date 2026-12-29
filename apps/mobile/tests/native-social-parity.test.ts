import assert from "node:assert/strict";
import { test } from "node:test";
import { achievementCatalogVersion, achievements, evaluateAchievements, isPastPoll } from "@moviemo/domain";
import type { ArchiveLog, GroupPoll } from "@moviemo/types";
import { achievementCacheFor } from "../src/social/achievement-cache";
import {
  achievementProgressValue, filterTitles, hasCurrentCatalog, needsMyVote, pollStanding, profileRecords,
} from "../src/social/profile-model";

const collection = {
  catalogVersion: achievementCatalogVersion,
  equippedTitle: "first-seat",
  achievements: evaluateAchievements([], "2026-12-20").map(item => ({
    ...item, holderCount: 0, unlockedAt: item.id === "first-seat" ? "2026-12-20T01:00:00Z" : null,
  })),
  population: { totalMembers: 5, calculatedAt: "2026-12-20T01:00:00Z" },
};

test("도전과제는 30초 전까지 재사용하고 5분까지 기존 결과를 보여주며 갱신한다", () => {
  const session = async () => {};
  const logs: ArchiveLog[] = [];
  const cache = achievementCacheFor(session, "me", logs);
  cache.remember(collection, 100);
  const reopened = achievementCacheFor(session, "me", logs);
  assert.equal(reopened.read(100 + 29_999)?.fresh, true);
  assert.equal(reopened.read(100 + 30_000)?.fresh, false);
  assert.equal(reopened.read(100 + 300_000)?.data, collection);
  assert.equal(reopened.read(100 + 300_001), null);
  cache.remember({ ...collection, catalogVersion: "old" });
  assert.equal(reopened.read(), null);
});

test("기록 변경, 다른 회원, 같은 회원의 새 로그인 세션에는 저장된 칭호를 넘기지 않는다", () => {
  const session = async () => {};
  const logs: ArchiveLog[] = [];
  const cache = achievementCacheFor(session, "me", logs);
  cache.remember(collection);
  assert.equal(achievementCacheFor(async () => {}, "me", logs).read(), null);
  assert.equal(achievementCacheFor(session, "other", logs).read(), null);
  achievementCacheFor(session, "me", logs).remember(collection);
  assert.equal(achievementCacheFor(session, "me", [...logs]).read(), null);
});

test("느린 조회보다 장착이 먼저 끝나면 이전 조회가 선택한 칭호를 덮어쓰지 않는다", async () => {
  const cache = achievementCacheFor(async () => {}, "me", []);
  const controller = new AbortController();
  const pending = cache.load(async () => collection, controller.signal);
  const equipped = { ...collection, equippedTitle: "horror-10" };
  cache.remember(equipped);
  assert.equal(await pending, undefined);
  assert.equal(cache.read()?.data, equipped);
  assert.equal(await cache.load(async () => assert.fail("최신 결과는 다시 요청하지 않는다"), controller.signal), equipped);
  cache.remember(equipped, Date.now() - 40_000);
  const cancelled = cache.load(async () => collection, controller.signal);
  controller.abort();
  assert.equal(await cancelled, undefined);
  assert.equal(cache.read()?.data, equipped);
});

test("일시적인 조회 실패 시 이전 결과를 유지하고 재시도 성공 시 새 결과를 저장한다", async () => {
  const cache = achievementCacheFor(async () => {}, "me", []);
  const { signal } = new AbortController();
  cache.remember(collection, Date.now() - 40_000);
  await assert.rejects(cache.load(async () => { throw new Error("offline"); }, signal), /offline/);
  assert.equal(cache.read()?.data, collection);
  assert.equal(cache.read()?.fresh, false);
  const updated = { ...collection, equippedTitle: "comedy-10" };
  assert.equal(await cache.load(async () => updated, signal), updated);
  assert.equal(cache.read()?.fresh, true);
  assert.equal(cache.read()?.data, updated);
});

test("황금과 장르 조건을 함께 검색하고 획득 필터에는 실제 달성한 칭호만 남긴다", () => {
  assert.equal(hasCurrentCatalog(collection), true);
  assert.equal(filterTitles(collection, "전체", "").length, achievements.length);
  assert.deepEqual(filterTitles(collection, "황금", " 공포 ").map(item => item.title.id), ["horror-100"]);
  assert.ok(filterTitles(collection, "취향", "sf").length > 0);
  assert.deepEqual(filterTitles(collection, "획득", "").map(item => item.title.id), ["first-seat"]);
  assert.equal(hasCurrentCatalog({ ...collection, catalogVersion: "old" }), false);
  const duplicate = [...collection.achievements];
  duplicate[1] = duplicate[0];
  assert.equal(hasCurrentCatalog({ ...collection, achievements: duplicate }), false);
});

test("칭호와 달성 조건의 번역으로 검색해도 원래 분류와 달성 상태를 유지한다", () => {
  const achievement = achievements.find(item => item.id === "horror-100")!;
  const translations = new Map([[achievement.title, "Horror fan"], [achievement.condition, "Watch 100 frightening movies"]]);
  const translate = (message: string) => translations.get(message) ?? message;
  for (const query of ["horror", "Frightening", "공포"]) {
    const matches = filterTitles(collection, "황금", query, translate);
    assert.deepEqual(matches.map(match => match.title.id), [achievement.id]);
    assert.equal(matches[0].title.title, achievement.title);
  }
  assert.equal(filterTitles(collection, "획득", "Horror fan", translate).length, 0);
});

test("달성 후 기록을 수정해도 완료를 유지하고 진행률은 100%를 넘지 않는다", () => {
  const progress = { ...collection.achievements[0], current: 1, target: 10 };
  assert.equal(achievementProgressValue({ ...progress, unlockedAt: "2026-12-20" }), 10);
  assert.equal(achievementProgressValue({ ...progress, current: 99, unlockedAt: null }), 10);
  assert.equal(achievementProgressValue({ ...progress, unlockedAt: null }), 1);
});

test("재관람은 영화별 최신 별점만 세고 작성한 리뷰는 관람별로 연다", () => {
  const entry = { movieId: "m", review: "첫 번째", rating: 4, createdAt: "2026-12-01" };
  const logs = [entry, { ...entry, review: "두 번째", createdAt: "2026-12-03" }, { ...entry, movieId: "n", review: " ", rating: null }] as ArchiveLog[];
  const records = profileRecords(logs);
  assert.deepEqual(records.rated.map(log => log.review), ["두 번째"]);
  assert.deepEqual(records.reviews.map(log => log.review), ["두 번째", "첫 번째"]);
});

test("미참여 시 순위를 숨기고 동점과 선정작, 지난 투표를 구분한다", () => {
  const candidate = { id: "a", movie: { title: "A" }, isMyVote: false, voteCount: null };
  const poll = { isClosed: false, watchedAt: null, voterCount: 1, candidates: [candidate] } as GroupPoll;
  assert.equal(needsMyVote(poll), true);
  assert.equal(pollStanding(poll), null);
  poll.candidates[0].voteCount = 1;
  assert.equal(pollStanding(poll), null);
  poll.candidates[0].isMyVote = true;
  assert.equal(needsMyVote(poll), false);
  assert.equal(pollStanding(poll), "1등 · A");
  poll.candidates.push({ ...poll.candidates[0], id: "b", isMyVote: false });
  assert.equal(pollStanding(poll), "2편이 동점");
  poll.isClosed = true;
  poll.decidedCandidateId = "a";
  assert.equal(pollStanding(poll), "결정 · A");
  assert.equal(isPastPoll(poll), false);
  poll.watchedAt = "2026-12-20";
  assert.equal(isPastPoll(poll), true);
});
