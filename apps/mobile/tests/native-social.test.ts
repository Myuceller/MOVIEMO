import assert from "node:assert/strict";
import { test } from "node:test";
import { searchMembersAndMovies } from "../src/member-search-api";
import { requestJson } from "../src/native-api";
import {
  achievementCatalogVersion, achievements, avatarOrnament, findLeadingCandidates, findPollWinner,
} from "@moviemo/domain";
import {
  describePollVotes, friendshipActions, getProfileChanges, hasWatcherListChanged, pollDeadline, publicQuery,
  readSharedCollection, sharedListQuery, socialQuery, socialViewer, toggleSelection, watcherPermissions,
} from "../src/social/model";

test("닉네임만 저장하면 다른 기기에서 바꾼 나만 보기 설정을 덮어쓰지 않는다", () => {
  const saved = { displayName: "처음", collectionVisibility: "public" } as const;
  const changes = getProfileChanges(saved, { ...saved, displayName: "  영화친구  " });
  assert.deepEqual(changes, { displayName: "영화친구" });
  const updated = { displayName: "영화친구", collectionVisibility: "private" } as const;
  assert.equal(getProfileChanges(updated, updated), null);
  assert.deepEqual(getProfileChanges(updated, { ...updated, collectionVisibility: "friends" }), {
    collectionVisibility: "friends",
  });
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

test("검색어의 기호와 공개 기록 커서가 다른 쿼리로 해석되지 않는다", () => {
  const origin = "https://unit.test";
  const member = new URL(socialQuery("discover", "  김&민 + ?  ", 2), origin);
  assert.equal(member.pathname, "/api/social");
  assert.deepEqual(Object.fromEntries(member.searchParams), { tab: "discover", page: "2", q: "김&민 + ?" });
  const publicPage = new URL(publicQuery("민", "a_b", "next_2"), origin);
  assert.equal(publicPage.pathname, "/api/public/social");
  assert.deepEqual(Object.fromEntries(publicPage.searchParams), { profile: "a_b", cursor: "next_2", q: "민" });
  assert.equal(sharedListQuery("blue", "list"), "/api/groups?id=blue&list=list");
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

test("공개 피드에서 회원과 서버 게스트의 차단을 적용하고, 기기만 쓰는 방문자는 인증 없이 읽는다", async context => {
  const headers: (string | null)[] = [];
  context.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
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
    await requestJson("https://unit.test", publicQuery(""), viewer.token);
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
  const linked = socialViewer({ user: { id: "viewer", is_anonymous: false }, access_token: "linked" });
  assert.equal(linked.userId, guest.userId);
  assert.equal(linked.isMember, true);
  await requestJson(origin, "/api/groups", linked.token);
  assert.deepEqual(requests, [
    { path: "/api/search?q=kim&category=user&page=1", authorization: "Bearer first" },
    { path: "/api/social?tab=discover&page=1&q=kim", authorization: "Bearer first" },
    { path: "/api/groups", authorization: "Bearer first" },
    { path: "/api/groups", authorization: "Bearer linked" },
  ]);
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
