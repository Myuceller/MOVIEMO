import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import type { ArchiveLog, DiscoveryList, DiscoveryListItem, FilmList } from "@moviemo/types";
import {
  canManageExposure, competitionPath, directoryGroups, discoveryListTitle, discoveryMoviePage, discoveryPath, fetchListExposure,
  fetchListPreview, filterByViewing, getListProgress, listPath, listSectionNeedsAccount, listsForSection,
  setListExposure, withDeviceViewings, type ListViewOptions,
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

test("발견은 미리보기만 한 번 요청하고 전체 응답을 주는 구버전 서버에서도 추가 요청하지 않는다", async context => {
  const featured = preview("director", "director");
  const oldResponse = { curated: [featured], recommended: [], members: [], saved: [] };
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return Response.json(requests.length === 1 ? { lists: [featured] } : oldResponse);
  });
  const signal = new AbortController().signal;
  const origin = "https://example.test";
  assert.deepEqual(await fetchListPreview(origin, undefined, signal), [featured]);
  assert.deepEqual(await fetchListPreview(origin, "account", signal), [featured]);
  const previewPath = origin + "/api/list-discovery?view=preview";
  assert.deepEqual(requests, [previewPath, previewPath]);
});

test("게스트와 회원의 미리보기·둘러보기에는 서버 관람률을 표시하고 기기 모드에서는 숨긴다", async context => {
  const featured = { ...preview("films", "director"), watchedCount: 2, itemCount: 3 };
  context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer guest-token");
    assert.equal(options.body, undefined);
    return Response.json({ lists: [featured] });
  });
  const guest = socialViewer({ user: { id: "guest", is_anonymous: true }, access_token: "guest-token" });
  const [list] = await fetchListPreview("https://example.test", guest.token, new AbortController().signal);
  const member = socialViewer({ user: { id: "member" }, access_token: "member-token" });
  const expected = { watchedCount: 2, percentage: 67 };
  assert.deepEqual(getListProgress(guest, list), expected);
  assert.deepEqual(getListProgress(member, list), expected);
  assert.deepEqual(getListProgress(guest, { ...list, watchedCount: 0 }), { watchedCount: 0, percentage: 0 });
  assert.equal(getListProgress(socialViewer(null), list), null);
});

test("서버 게스트와 회원은 추천·내 리스트·저장됨을 열고 기기 전용은 계정 연결 안내를 받는다", () => {
  const device = socialViewer(null);
  const guest = socialViewer({ user: { id: "guest", is_anonymous: true }, access_token: "guest-token" });
  const member = socialViewer({ user: { id: "member" }, access_token: "member-token" });
  assert.equal(listSectionNeedsAccount(device, "all"), false);
  assert.equal(listSectionNeedsAccount(device, "recommended"), true);
  assert.equal(listSectionNeedsAccount(guest, "recommended"), false);
  assert.equal(listSectionNeedsAccount(member, "recommended"), false);
  for (const section of ["mine", "saved"] as const) {
    assert.equal(listSectionNeedsAccount(device, section), true);
    assert.equal(listSectionNeedsAccount(guest, section), false);
    assert.equal(listSectionNeedsAccount(member, section), false);
  }
});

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

test("둘러보기에서 시상식과 영화제를 구분하고 BIFF, 시상 부문, 한글·영문 감독 이름을 검색한다", () => {
  const festival = preview("biff", "award");
  festival.title = "부산국제영화제 대상";
  festival.award = {
    name: "부산국제영화제", primaryId: festival.id, competitionLabel: "경쟁작",
    categories: [{ id: "new-currents", label: "뉴 커런츠상", itemCount: 5 }],
  };
  const director = { ...preview("alejandro-gonzalez", "director"), title: "알레한드로 곤살레스의 영화들" };
  const overview = { curated: [festival, director, preview("oscar", "award")], members: [], saved: [], recommended: [] };
  assert.deepEqual(directoryGroups(overview, "all", "").map(group => group.title), ["영화 시상식", "영화제", "감독별 장편 영화"]);
  for (const query of ["BIFF", "부산 국제 영화제"]) {
    assert.deepEqual(directoryGroups(overview, "all", query), [{ title: "영화제", data: [festival] }]);
  }
  assert.deepEqual(directoryGroups(overview, "award", "뉴커런츠")[0].data.map(entry => entry.id), ["new-currents"]);
  for (const query of ["알레한드로곤살레스", "Alejandro González"]) {
    assert.deepEqual(directoryGroups(overview, "all", query)[0].data, [director]);
  }
});

test("영어 검색은 번역한 시상 부문과 원문을 찾고 회원이 직접 붙인 제목은 그대로 유지한다", () => {
  const english = getTranslator("en");
  const award = preview("biff", "award");
  award.award = {
    name: "부산국제영화제", primaryId: award.id, competitionLabel: "경쟁작",
    categories: [{ id: "new-currents", label: "뉴 커런츠상", itemCount: 5 }],
  };
  const title = "크리스토퍼 놀란의 영화들";
  const director = { ...preview("director", "director"), title };
  const member = { ...preview("member", "member"), title };
  const overview = { curated: [award, director], members: [member], saved: [], recommended: [] };
  assert.equal(discoveryListTitle(member, english), title);
  assert.deepEqual(directoryGroups(overview, "all", "Christopher Nolan", english)[0].data, [director]);
  assert.deepEqual(directoryGroups(overview, "members", "Christopher Nolan", english), []);
  assert.deepEqual(directoryGroups(overview, "all", "Busan", english), [{ title: "Film festivals", data: [award] }]);
  for (const query of ["New Currents", "뉴 커런츠"]) {
    const [group] = directoryGroups(overview, "award", query, english);
    assert.deepEqual(group.data, [{
      kind: "category", id: "new-currents", title: "Busan International Film Festival New Currents Award", itemCount: 5,
    }]);
  }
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

test("수상 연대로 좁혀도 전체 관람 수와 원래 순서를 유지하고 개봉 연도와 별점으로 정렬한다", () => {
  const items = Array.from({ length: 15 }, (_, index) => ({
    ...listedMovie(String(index)), awardYear: index === 14 ? 2000 : 1990,
    watched: index === 14 || index < 2, rating: index < 2 ? index : null,
  }));
  items[2].movie.year = 1989;
  items[3].movie.year = 1991;
  const options: ListViewOptions = { filter: "all", decade: 1990, order: "year", layout: "poster", page: 2 };
  const page = discoveryMoviePage(items, options);
  assert.deepEqual(page.decades, [2000, 1990]);
  assert.equal(page.watched, 3);
  assert.equal(page.matchingCount, 14);
  assert.equal(page.totalPages, 2);
  assert.deepEqual(page.pageItems.map(item => item.movie.id), ["3", "2"]);
  const rated = discoveryMoviePage(items, { ...options, order: "rating", filter: "watched" });
  assert.equal(rated.page, 1);
  assert.deepEqual(rated.pageItems.map(item => item.rating), [1, 0]);
  assert.equal(rated.watched, 3);
  assert.equal(items[0].movie.id, "0");
});

test("공개 리스트에는 관람·차단 확인용 게스트 토큰을 보내고 방문자나 수상 후보 조회에는 보내지 않는다", async context => {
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
