import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog, DiscoveryList, DiscoveryListItem, FilmList } from "@moviemo/types";
import {
  canManageExposure, competitionPath, discoveryPath, fetchListExposure, filterByViewing, listPath,
  listsForSection, setListExposure, withDeviceViewings,
} from "../src/list-discovery-model";
import { requestJson } from "../src/native-api";
import { getMemberToken, socialViewer } from "../src/social/model";

test("소유자의 영화가 담긴 전체 공개 리스트에서만 소개를 선택할 수 있다", () => {
  const list: FilmList = {
    id: "films", ownerId: "owner", ownerName: "회원", visibility: "public", title: "영화들",
    description: "", revision: 7, updatedAt: "2026-12-27", items: [listedMovie("1")],
  };
  assert.equal(canManageExposure(list, "owner"), true);
  assert.equal(canManageExposure(list, "friend"), false);
  assert.equal(canManageExposure(list), false);
  assert.equal(canManageExposure({ ...list, items: [] }, "owner"), false);
  assert.equal(canManageExposure({ ...list, visibility: "private" }, "owner"), false);
  assert.equal(canManageExposure({ ...list, visibility: "friends" }, "owner"), false);
  assert.equal(canManageExposure({
    id: "tiers", ownerId: "owner", ownerName: "회원", visibility: "public", title: "티어표",
    revision: 7, updatedAt: "2026-12-27", items: [{ movie: listedMovie("1").movie, rankId: null }],
    ranks: [], isDefault: false,
  }, "owner"), false);
});

test("발견 소개 설정 조회는 읽기만 하고 변경 요청에는 확인한 버전과 동의 여부만 보낸다", async context => {
  const origin = "https://example.test";
  const requests: RequestInit[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, origin + "/api/list-discovery/films/exposure");
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer member");
    requests.push(options);
    return Response.json({ listed: requests.length === 2 });
  });
  const current = await fetchListExposure(origin, "member", "films", new AbortController().signal);
  assert.equal(current.listed, false);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body, undefined);
  assert.equal(requests[0].method ?? "GET", "GET");
  for (const listed of [true, false]) {
    const updated = await setListExposure(origin, "member", "films", { listed, revision: 7 });
    assert.equal(updated.listed, listed);
    assert.equal(requests.at(-1)?.method, "PUT");
    assert.deepEqual(JSON.parse(String(requests.at(-1)?.body)), { listed, revision: 7 });
  }
});

function preview(id: string, kind: DiscoveryList["kind"]): DiscoveryList {
  return {
    id, kind, title: id, description: "", ownerName: "무비모", itemCount: 1,
    posters: [], watchedCount: 0, likedCount: 0, saved: false,
  };
}

test("수상작과 감독을 나누고, 저장한 개별 부문과 회원 리스트는 서버 순서대로 유지한다", () => {
  const award = preview("festival", "award");
  const category = preview("festival-category", "award");
  const director = preview("director", "director");
  const member = preview("public", "member");
  const overview = {
    curated: [director, award], saved: [category, member], members: [member], recommended: [award],
  };
  assert.deepEqual(listsForSection(overview, "award"), [award]);
  assert.deepEqual(listsForSection(overview, "director"), [director]);
  assert.deepEqual(listsForSection(overview, "saved"), [category, member]);
  assert.deepEqual(listsForSection(overview, "members"), [member]);
  assert.deepEqual(listsForSection(overview, "recommended"), [award]);
});

function listedMovie(id: string): DiscoveryListItem {
  return {
    watched: false, rating: null, note: "",
    movie: {
      id, title: id, originalTitle: "", year: 2026, genres: [], rating: null,
      source: "tmdb", description: "", poster: "", director: null, runtime: null, detailLoaded: false,
    },
  };
}

function viewing(movieId: string, createdAt: string, rating: number | null): ArchiveLog {
  return { movieId, id: createdAt, createdAt, rating, watchedOn: "", review: "", themes: {}, spoiler: false };
}

test("기기 기록에서는 마지막 재관람을 반영하고 별점 없는 관람과 0점, 미관람을 구별한다", () => {
  const items = ["1", "2", "3"].map(listedMovie);
  const merged = withDeviceViewings(items, [
    viewing("1", "2026-03-01", null), viewing("2", "2026-02-01", 0), viewing("1", "2026-01-01", 4),
  ]);
  assert.deepEqual(filterByViewing(merged, "watched").map(item => item.rating), [null, 0]);
  assert.deepEqual(filterByViewing(merged, "unseen"), [items[2]]);
  assert.equal(filterByViewing(merged, "all").length, 3);
  assert.equal(items[0].watched, false);
});

test("공개 리스트에는 차단 확인용 게스트 토큰만 보내고 방문자나 수상 후보 조회에는 보내지 않는다", async context => {
  const requests: { url: string; options: RequestInit }[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    requests.push({ url, options });
    return Response.json({});
  });
  const origin = "https://example.test";
  const guest = socialViewer({ user: { id: "anonymous", is_anonymous: true }, access_token: "guest-token" });
  await requestJson(origin, discoveryPath, socialViewer(null).token);
  await requestJson(origin, competitionPath("a/b", "2020 #1"), getMemberToken(guest));
  await requestJson(origin, discoveryPath, guest.token);
  await requestJson(origin, listPath("public"), guest.token);
  const member = socialViewer({ user: { id: "member" }, access_token: "member-token" });
  assert.equal(getMemberToken(member), "member-token");
  assert.equal(requests[0].url, origin + "/api/list-discovery");
  assert.equal(requests[1].url, origin + "/api/list-discovery/a%2Fb/competitions/2020%20%231");
  assert.deepEqual(requests.map(({ options }) => new Headers(options.headers).get("Authorization")), [
    null, null, "Bearer guest-token", "Bearer guest-token",
  ]);
  for (const { options } of requests) {
    assert.equal(options.body, undefined);
  }
  assert.equal(listPath("category"), "/api/list-discovery/category");
});
