import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { describeSharedCounts } from "@moviemo/domain/social-taste";
import { getClientLocale, setClientLocale } from "@moviemo/i18n/store";
import { searchMembersAndMovies } from "../src/member-search-api";
import type { ArchiveMovie } from "@moviemo/types";
import { ApiError, requestJson } from "../src/native-api";
import { isBlockedMemberProfile, reportDate } from "../src/social/safety-model";
import {
  achievementCatalogVersion, achievements, avatarOrnament, findLeadingCandidates, findPollWinner, withExpectedSharing,
} from "@moviemo/domain";
import {
  availablePollSuggestions, describePollVotes, describeSharedFields,
  friendshipActions, getProfileChanges, getVisibilityDraft, hasWatcherListChanged,
  orderedCandidates, pollDate, pollDeadline, publicProfileQuery, supportsFieldSharing,
  readSharedCollection, sharedListQuery, socialQuery, socialViewer, toggleSelection, watcherPermissions,
} from "../src/social/model";

test("닉네임만 저장하면 다른 기기에서 바꾼 나만 보기 설정을 덮어쓰지 않는다", () => {
  const saved = { displayName: "처음", collectionVisibility: "public" } as const;
  const changes = getProfileChanges(saved, { ...saved, displayName: "  영화친구  " });
  assert.deepEqual(changes, { displayName: "영화친구" });
  const updated = {
    displayName: "영화친구", collectionVisibility: "private", shareRatings: true, shareReviews: true,
  } as const;
  assert.equal(getProfileChanges(updated, updated), null);
  assert.deepEqual(getProfileChanges(updated, { ...updated, collectionVisibility: "friends" }), {
    collectionVisibility: "friends",
  });
});

test("나만 보기에서 친구에게 별점만 공개할 때 리뷰 숨김을 같은 요청으로 저장한다", async context => {
  const saved = {
    displayName: "관객", collectionVisibility: "private", shareRatings: true, shareReviews: true,
  } as const;
  const draft = { ...saved, collectionVisibility: "friends", shareReviews: false } as const;
  const requests: RequestInit[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, "https://example.test/api/social");
    requests.push(options);
    return Response.json(draft);
  });
  const changes = getProfileChanges(saved, draft);
  assert.ok(changes);
  await requestJson("https://example.test", "/api/social", "guest", {
    method: "PATCH", body: withExpectedSharing(saved, changes),
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, "PATCH");
  assert.equal(new Headers(requests[0].headers).get("Authorization"), "Bearer guest");
  assert.deepEqual(JSON.parse(String(requests[0].body)), {
    collectionVisibility: "friends",
    shareReviews: false,
    expectedSharing: { collectionVisibility: "private", shareRatings: true, shareReviews: true },
  });
  assert.equal(describeSharedFields(draft), "별점만 공개");
});

test("별점·리뷰만 변경해도 편집 전에 본 실제 공개 상태를 보내고 닉네임·구서버 요청은 유지한다", () => {
  const original = { collectionVisibility: "friends", shareRatings: false, shareReviews: true } as const;
  const saved = { ...original, shareRatings: false, displayName: "관객" };
  assert.deepEqual(withExpectedSharing(saved, { displayName: "새 이름" }), { displayName: "새 이름" });
  assert.deepEqual(withExpectedSharing(saved, { shareRatings: true }), {
    shareRatings: true, expectedSharing: original,
  });
  const changes = { displayName: "친구", shareReviews: false };
  const body = withExpectedSharing(saved, changes);
  saved.shareRatings = true;
  assert.deepEqual(body, { displayName: "친구", shareReviews: false, expectedSharing: original });
  assert.deepEqual(changes, { displayName: "친구", shareReviews: false });
  const legacy = { collectionVisibility: "public", shareReviews: false } as const;
  assert.deepEqual(withExpectedSharing(legacy, { collectionVisibility: "private" }), {
    collectionVisibility: "private",
  });
});

test("다른 기기에서 공개 범위를 바꾼 경우 409를 성공으로 처리하거나 자동 재전송하지 않는다", async context => {
  const saved = { collectionVisibility: "friends", shareRatings: false, shareReviews: false } as const;
  const request = context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    assert.deepEqual(JSON.parse(String(options.body)), { shareRatings: true, expectedSharing: saved });
    return Response.json({ error: { code: "SHARING_CHANGED" } }, { status: 409 });
  });
  await assert.rejects(requestJson("https://example.test", "/api/social", "guest", {
    method: "PATCH", body: withExpectedSharing(saved, { shareRatings: true }),
  }), { status: 409, code: "SHARING_CHANGED" });
  assert.equal(request.mock.callCount(), 1);
});

test("리뷰만 공개하거나 관람 사실만 공개할 때 바뀐 항목만 보내고 기존 숨김은 유지한다", () => {
  const saved = {
    displayName: "관객", collectionVisibility: "friends", shareRatings: true, shareReviews: true,
  } as const;
  const reviewsOnly = { ...saved, shareRatings: false };
  const neither = { ...reviewsOnly, shareReviews: false };
  assert.equal(supportsFieldSharing(saved), true);
  assert.deepEqual(getProfileChanges(saved, reviewsOnly), { shareRatings: false });
  assert.deepEqual(getProfileChanges(reviewsOnly, neither), { shareReviews: false });
  assert.deepEqual(getProfileChanges(neither, reviewsOnly), { shareReviews: true });
  assert.deepEqual(getProfileChanges(reviewsOnly, { ...reviewsOnly, collectionVisibility: "public" }), {
    collectionVisibility: "public", shareRatings: false,
  });
  assert.deepEqual(getProfileChanges(reviewsOnly, { ...saved, collectionVisibility: "private" }), {
    collectionVisibility: "private",
  });
  assert.deepEqual(getProfileChanges(neither, { ...neither, displayName: "새 이름" }), { displayName: "새 이름" });
  assert.deepEqual(getVisibilityDraft(neither), {
    collectionVisibility: "friends", shareRatings: false, shareReviews: false,
  });
  assert.equal(describeSharedFields(saved), "별점과 리뷰 공개");
  assert.equal(describeSharedFields(reviewsOnly), "리뷰만 공개");
  assert.equal(describeSharedFields(neither), "관람 사실만 공개");
  assert.equal(getProfileChanges(neither, neither), null);
});

test("구서버가 개별 설정을 보내지 않으면 공개를 확대하지 않고 이름 변경과 나만 보기는 허용한다", () => {
  const legacy = { displayName: "관객", collectionVisibility: "private" } as const;
  assert.equal(supportsFieldSharing(legacy), false);
  assert.equal(supportsFieldSharing({ ...legacy, shareReviews: true }), false);
  assert.deepEqual(getVisibilityDraft(legacy), {
    collectionVisibility: "private", shareRatings: true, shareReviews: true,
  });
  assert.equal(getProfileChanges(legacy, { ...legacy, collectionVisibility: "friends" }), null);
  assert.equal(getProfileChanges(legacy, { ...legacy, collectionVisibility: "public", shareReviews: false }), null);
  assert.deepEqual(getProfileChanges(legacy, { ...legacy, displayName: "새 이름" }), { displayName: "새 이름" });
  assert.deepEqual(getProfileChanges({ ...legacy, collectionVisibility: "public" }, legacy), {
    collectionVisibility: "private",
  });
});

test("타인의 공개 프로필과 검색에서 숨겨진 항목은 생략하고 실제 0개는 구별한다", () => {
  assert.equal(describeSharedCounts({ ratedCount: 0, reviewCount: null }), "평가 0편");
  assert.equal(describeSharedCounts({ ratedCount: null, reviewCount: 0 }), "리뷰 0개");
  assert.equal(describeSharedCounts({ ratedCount: null, reviewCount: null }), "관람 사실만 공개");
  assert.equal(describeSharedCounts({ ratedCount: 2, reviewCount: 1 }), "평가 2편 · 감상 1개");
  assert.equal(describeSharedCounts({ ratedCount: 0, reviewCount: 1, shareRatings: false }), "리뷰 1개");
  assert.equal(describeSharedCounts({ ratedCount: 2, reviewCount: 0, shareReviews: false }), "평가 2편");
});

test("이름과 공개 범위 변경은 함께 저장하며 빈 이름이나 앞뒤 공백만 바꿨을 때는 저장하지 않는다", () => {
  const saved = { displayName: "관객", collectionVisibility: "friends" } as const;
  assert.deepEqual(getProfileChanges(saved, { displayName: "단골", collectionVisibility: "private" }), {
    displayName: "단골",
    collectionVisibility: "private",
  });
  assert.equal(getProfileChanges(saved, { ...saved, displayName: " 관객 " }), null);
  assert.equal(getProfileChanges(saved, { displayName: "   ", collectionVisibility: "public" }), null);
});

test("친구 관계마다 신청·수락·거절·취소·해제 중 가능한 동작만 제공한다", () => {
  assert.deepEqual(friendshipActions.incoming, ["accept", "decline"]);
  assert.deepEqual(friendshipActions.outgoing, ["cancel"]);
  assert.deepEqual(friendshipActions.none, ["request"]);
  assert.deepEqual(friendshipActions.friends, ["remove"]);
});

test("차단한 당사자의 프로필에서만 목록으로 돌아가고 다른 프로필과 그룹은 유지한다", () => {
  const profile = { name: "MemberProfile", params: { id: "member" } };
  assert.equal(isBlockedMemberProfile(profile, "member"), true);
  assert.equal(isBlockedMemberProfile(profile, "other"), false);
  assert.equal(isBlockedMemberProfile({ name: "Group", params: { id: "member" } }, "member"), false);
  assert.equal(isBlockedMemberProfile({ name: "Home" }, "member"), false);
});

test("한국 시각으로 새해 새벽에 접수해도 웹과 동일한 신고 원본 날짜를 표시한다", () => {
  assert.equal(reportDate("2026-12-31T15:30:00Z"), "2026-12-31");
});

test("친구 검색어와 개별 프로필 페이지 커서의 기호가 다른 쿼리로 해석되지 않는다", () => {
  const origin = "https://unit.test";
  const member = new URL(socialQuery("discover", "  김&민 + ?  ", 2), origin);
  assert.equal(member.pathname, "/api/social");
  assert.deepEqual(Object.fromEntries(member.searchParams), { tab: "discover", page: "2", q: "김&민 + ?" });
  const publicPage = new URL(publicProfileQuery("a_b", "next_2&q=민"), origin);
  assert.equal(publicPage.pathname, "/api/public/social");
  assert.deepEqual(Object.fromEntries(publicPage.searchParams), { profile: "a_b", cursor: "next_2&q=민" });
  assert.equal(sharedListQuery("blue", "list"), "/api/groups?id=blue&list=list");
});

test("그룹 추천에서 기존 후보, 중복 영화, 함께 본 영화와 리스트는 제외한다", () => {
  const movie: ArchiveMovie = {
    id: "1", title: "후보", originalTitle: "", year: null, genres: [], rating: null, poster: "",
    description: "", source: "sample", director: null, runtime: null, detailLoaded: false,
  };
  const suggestion = { ...movie, id: "2", title: "추천" };
  const results = availablePollSuggestions([
    { movie, movieCategory: "recommendation" },
    { movie: suggestion, movieCategory: "recommendation" },
    { movie: suggestion, movieCategory: "recommendation" },
    { movie: { ...movie, id: "3" }, movieCategory: "watched" },
    { movie: null, movieCategory: null },
  ], [{ movie }]);
  assert.deepEqual(results, [suggestion]);
});

test("마감 투표만 득표순으로 정렬하고 동점과 진행 중인 후보는 등록 순서를 유지한다", () => {
  const first = { id: "first", voteCount: 1 };
  const second = { id: "second", voteCount: 3 };
  const third = { id: "third", voteCount: 3 };
  const candidates = [first, second, third];
  assert.deepEqual(orderedCandidates(candidates, true), [second, third, first]);
  assert.deepEqual(orderedCandidates(candidates, false), [first, second, third]);
});

test("직접 지정 기본값은 윤년과 연말에도 현지 날짜로 일주일 뒤 18시다", () => {
  const leapYear = new Date(2028, 1, 22, 23, 59);
  const yearEnd = new Date(2028, 11, 28, 0, 1);
  assert.equal(pollDate(7, leapYear), "2028-02-29");
  assert.equal(pollDate(7, yearEnd), "2029-01-04");
  assert.equal(pollDeadline("date", pollDate(7, yearEnd), yearEnd), new Date(2029, 0, 4, 18).toISOString());
});

test("마감 날짜는 현지 시각 18시로 계산하고 과거와 존재하지 않는 날짜를 거부한다", () => {
  const now = new Date(2028, 1, 26, 19);
  const deadline = new Date(2028, 1, 29, 18).toISOString();
  assert.equal(pollDeadline("threeDays", "", now), deadline);
  assert.equal(pollDeadline("date", "2028-02-29", now), deadline);
  assert.equal(pollDeadline("date", "2028-02-30", now), undefined);
  assert.equal(pollDeadline("date", "2028-02-26", now), undefined);
  assert.equal(pollDeadline("date", "2028-01-00", now), undefined);
  assert.equal(pollDeadline("none", "2028-02-29", now), null);
});

test("단일 투표는 기존 표를 교체하고 복수 투표와 함께 봄은 하나씩 추가·취소한다", () => {
  const saved = ["one"];
  assert.deepEqual(toggleSelection(saved, "two", false), ["two"]);
  assert.deepEqual(toggleSelection(saved, "one", false), []);
  const draft = toggleSelection(saved, "two");
  assert.deepEqual(draft, ["one", "two"]);
  assert.deepEqual(toggleSelection(draft, "one"), ["two"]);
  assert.deepEqual(saved, ["one"]);
});

test("개표 전, 동률, 무득표, 작성자 선택 및 단독 1위를 구분한다", () => {
  const first = { id: "a", voteCount: 1 };
  const second = { id: "b", voteCount: 1 };
  const poll = { isClosed: true, decidedCandidateId: null, candidates: [first, second] };
  assert.equal(findPollWinner(poll), null);
  assert.deepEqual(findLeadingCandidates(poll.candidates), [first, second]);
  assert.equal(findPollWinner({ ...poll, decidedCandidateId: "b" }), second);
  assert.equal(findPollWinner({ ...poll, candidates: [first] }), first);
  assert.equal(findPollWinner({ ...poll, candidates: [{ id: "a", voteCount: 0 }] }), null);
  assert.equal(findPollWinner({ ...poll, isClosed: false, candidates: [first] }), null);
});

test("익명 투표는 투표자 이름 없이 득표수로만 결과를 표시하고 선정작을 정한다", () => {
  const names = new Map([["me", "나"], ["friend", "친구"]]);
  const candidate = { id: "a", voteCount: 2, voterIds: ["me", "friend"] };
  assert.equal(describePollVotes(candidate, true, names), "2표");
  assert.equal(describePollVotes(candidate, false, names), "2표 · 나 · 친구");
  assert.equal(describePollVotes({ ...candidate, voteCount: null }, false, names), undefined);
  const anonymousWinner = { ...candidate, voterIds: null };
  const poll = {
    isClosed: true,
    decidedCandidateId: null,
    candidates: [anonymousWinner, { id: "b", voteCount: 1, voterIds: null }],
  };
  assert.equal(describePollVotes(anonymousWinner, true, names), "2표");
  assert.equal(findPollWinner(poll), anonymousWinner);
  assert.equal(findPollWinner({ ...poll, isClosed: false }), null);
});

test("영어 투표 결과는 득표수에 따라 단·복수를 구분하고 익명일 때만 닉네임을 숨긴다", () => {
  const t = getTranslator("en");
  const names = new Map([["viewer", "영화친구"]]);
  const candidate = { voteCount: 1, voterIds: ["viewer"] };
  assert.equal(describePollVotes(candidate, false, names, t), "1 vote · 영화친구");
  assert.equal(describePollVotes(candidate, true, names, t), "1 vote");
  assert.equal(describePollVotes({ ...candidate, voteCount: 2 }, true, names, t), "2 votes");
  assert.equal(describePollVotes({ ...candidate, voteCount: null }, false, names, t), undefined);
});

test("함께 본 명단은 작성자만 수정하고 다른 관람자는 본인만 뺄 수 있다", () => {
  const share = { authorId: "author", watchers: [{ id: "friend", name: "친구", avatarUrl: null }] };
  assert.deepEqual(watcherPermissions(share, "author"), { canEdit: true, canRemoveSelf: false });
  assert.deepEqual(watcherPermissions(share, "friend"), { canEdit: false, canRemoveSelf: true });
  assert.deepEqual(watcherPermissions(share, "member"), { canEdit: false, canRemoveSelf: false });
  assert.deepEqual(watcherPermissions(share, null), { canEdit: false, canRemoveSelf: false });
});

test("명단 편집 중 다른 멤버가 빠지거나 교체되면 저장을 막고 순서 변경은 허용한다", () => {
  const me = { id: "me", name: "나", avatarUrl: null };
  const friend = { id: "friend", name: "친구", avatarUrl: null };
  const expected = ["me", "friend"];
  assert.equal(hasWatcherListChanged(expected, [friend, me]), false);
  assert.equal(hasWatcherListChanged(expected, [me]), true);
  assert.equal(hasWatcherListChanged(expected, [me, { ...friend, id: "another" }]), true);
});

test("개별 공개 프로필 조회 시 회원과 게스트는 인증하고 기기 전용 방문자는 인증 없이 읽는다", async context => {
  const headers: (string | null)[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://unit.test/api/public/social?profile=profile-id");
    headers.push(new Headers(init.headers).get("Authorization"));
    return Response.json({ records: [] });
  });
  const member = socialViewer({ user: { id: "viewer" }, access_token: "member-session" });
  const anonymous = socialViewer({ user: { id: "guest", is_anonymous: true }, access_token: "anonymous-session" });
  const visitor = socialViewer(null);
  assert.deepEqual(member, { userId: "viewer", token: "member-session", isMember: true });
  assert.deepEqual(anonymous, { userId: "guest", token: "anonymous-session", isMember: false });
  assert.deepEqual(visitor, { userId: null, token: undefined, isMember: false });
  for (const viewer of [member, anonymous, visitor]) {
    await requestJson("https://unit.test", publicProfileQuery("profile-id"), viewer.token);
  }
  assert.deepEqual(headers, ["Bearer member-session", "Bearer anonymous-session", null]);
});

test("게스트로 친구를 찾고 같은 ID로 가입하면 새 인증 정보로 기존 그룹을 조회한다", async context => {
  const requests: { path: string; authorization: string | null }[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const { pathname, search } = new URL(url);
    requests.push({ path: pathname + search, authorization: new Headers(init.headers).get("Authorization") });
    return Response.json({});
  });
  const origin = "https://unit.test";
  const guest = socialViewer({ user: { id: "viewer", is_anonymous: true }, access_token: "first" });
  assert.ok(guest.token);
  await searchMembersAndMovies(origin, guest.token, "kim", "user", 1, new AbortController().signal);
  await requestJson(origin, socialQuery("discover", "kim", 1), guest.token);
  await requestJson(origin, "/api/groups", guest.token);
  await requestJson(origin, sharedListQuery("blue", "list"), guest.token);
  const linked = socialViewer({ user: { id: "viewer", is_anonymous: false }, access_token: "linked" });
  assert.equal(linked.userId, guest.userId);
  assert.equal(linked.isMember, true);
  await requestJson(origin, "/api/groups", linked.token);
  await requestJson(origin, sharedListQuery("blue", "list"), linked.token);
  assert.deepEqual(requests, [
    { path: "/api/search?q=kim&category=user&page=1", authorization: "Bearer first" },
    { path: "/api/social?tab=discover&page=1&q=kim", authorization: "Bearer first" },
    { path: "/api/groups", authorization: "Bearer first" },
    { path: "/api/groups?id=blue&list=list", authorization: "Bearer first" },
    { path: "/api/groups", authorization: "Bearer linked" },
    { path: "/api/groups?id=blue&list=list", authorization: "Bearer linked" },
  ]);
});

test("영어로 그룹 공유 리스트를 열 때 권한이 없으면 오류 문구만 번역하고 거절 상태와 코드를 유지한다", async context => {
  const previousLocale = getClientLocale();
  context.after(() => setClientLocale(previousLocale));
  setClientLocale("en");
  context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    assert.equal(new Headers(options.headers).get("Accept-Language"), "en");
    return Response.json({
      error: { code: "GROUP_NOT_FOUND", message: "그룹을 찾을 수 없거나 접근 권한이 없어요." },
    }, { status: 404 });
  });
  await assert.rejects(requestJson("https://unit.test", sharedListQuery("blue", "list"), "guest-session"), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 404);
    assert.equal(error.code, "GROUP_NOT_FOUND");
    assert.equal(error.message, "This group is unavailable or you don’t have access.");
    return true;
  });
});

test("앱과 웹이 같은 칭호 장식과 카탈로그를 사용한다", () => {
  assert.ok(achievementCatalogVersion.startsWith("titles-"));
  for (const title of achievements) {
    assert.deepEqual(avatarOrnament(title), title.ornament);
  }
});

test("공유 주소는 현재 서버에서 받은 리스트와 티어표 ID만 읽는다", () => {
  const origin = "https://unit.test";
  const id = "a38fa51b-db20-45cc-b288-804e744d57d2";
  const list = "/lists/" + id;
  assert.deepEqual(readSharedCollection(origin + list + "?shared=1", origin), { kind: "lists", id });
  assert.deepEqual(readSharedCollection(origin + "/tier-lists/" + id, origin), { kind: "tier-lists", id });
  assert.equal(readSharedCollection("https://unit.test.example" + list, origin), null);
  assert.equal(readSharedCollection("https://name@unit.test" + list, origin), null);
  assert.equal(readSharedCollection(origin + list + "/posters", origin), null);
  assert.equal(readSharedCollection(origin + "/lists/invalid", origin), null);
});
