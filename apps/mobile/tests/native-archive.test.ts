import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import type { ArchiveLog, ArchiveMovie, ArchiveResponse, PersonalArchive } from "@moviemo/types";
import {
  calendarCells,
  collectionRows,
  indexRatingPeers,
  matchesQuery,
  seoulDate,
  shiftMonth,
  toArchiveMovie,
  validViewingDate,
} from "../src/archive/model";
import { createArchiveStore } from "../src/archive/store";

const movie: ArchiveMovie = {
  id: "10",
  title: "시네마",
  originalTitle: "Cinema",
  year: 2000,
  genres: ["드라마"],
  poster: "/images/poster-placeholder.svg",
  source: "tmdb",
  rating: 4,
  runtime: 122,
  director: "김감독",
  description: "테스트 영화",
  detailLoaded: true,
};
const log: ArchiveLog = {
  id: "view-1",
  movieId: movie.id,
  rating: 4.3,
  watchedOn: "2026-02-09",
  review: "석양이 좋았다",
  themes: { ost: 4.4, direction: 4.7 },
  spoiler: false,
  createdAt: "2026-02-09T09:00:00.000Z",
};
const empty: ArchiveResponse = { archive: { catalog: [], logs: [], watchlist: [] }, revision: 0 };
const stored: ArchiveResponse = {
  archive: { catalog: [movie], logs: [log], watchlist: [] },
  revision: 2,
};

type Request = Parameters<typeof createArchiveStore>[0];
function mockStore(...responses: unknown[]) {
  const requests: { path: string; token: string; method: string; body: unknown; signal: AbortSignal }[] = [];
  const request: Request = async <T>(path: string, token: string, options: Parameters<Request>[2]) => {
    requests.push({ path, token, method: options.method ?? "GET", body: options.body, signal: options.signal });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response as T;
  };
  return { store: createArchiveStore(request, "test-token"), requests };
}

test("비로그인 상태와 첫 조회 실패 시 빈 기록으로 저장하지 않는다", async () => {
  const { store, requests } = mockStore(new Error("offline"));
  await store.refresh();
  assert.equal(store.getSnapshot().revision, null);
  assert.ok(store.getSnapshot().error);
  assert.equal(await store.saveRecord(movie, log), false);
  store.stop();
  await store.refresh();
  assert.equal(await store.saveWatchlist(movie, true), false);
  assert.equal(requests.length, 1);
});

test("찜 → 기록 → 수정 → 재관람은 개별 PUT을 보내고 확정된 버전만 사용한다", async () => {
  const edited = { ...log, rating: 0, spoiler: true };
  const second = { ...log, id: "view-2", rating: null, watchedOn: "" };
  const { store, requests } = mockStore(
    empty,
    { saved: true, movieId: movie.id, movie, removedMovie: false, revision: 1 },
    { log, movie, revision: 2 },
    { log: edited, movie, revision: 3 },
    { log: second, movie, revision: 4 },
  );
  await store.refresh();
  assert.equal(await store.saveWatchlist(movie, true), true);
  assert.deepEqual(store.getSnapshot().archive.watchlist, [movie.id]);
  assert.equal(await store.saveRecord(movie, { ...log, review: "   " + log.review }), true);
  assert.deepEqual(store.getSnapshot().archive, stored.archive);
  assert.equal(await store.saveRecord(movie, edited, log), true);
  assert.deepEqual(store.getSnapshot().archive.logs, [edited]);
  assert.equal(await store.saveRecord(movie, second), true);
  assert.deepEqual(store.getSnapshot().archive.logs, [edited, second]);
  assert.equal(store.getSnapshot().revision, 4);
  assert.deepEqual(requests.map(({ method, path, body }) => [method, path, body]), [
    ["GET", "/api/archive", undefined],
    ["PUT", "/api/archive/watchlist", { saved: true, movie, revision: 0 }],
    ["PUT", "/api/archive/log", { log, movie, revision: 1 }],
    ["PUT", "/api/archive/log", { log: edited, movie, revision: 2 }],
    ["PUT", "/api/archive/log", { log: second, movie, revision: 3 }],
  ]);
  assert.ok(requests.every(request => request.token === "test-token"));
});

test("찜 해제는 해당 영화를 더 사용하지 않는다는 서버 응답이 있을 때만 목록에서 제거한다", async () => {
  for (const removedMovie of [true, false]) {
    const logs = removedMovie ? [] : [log];
    const { store, requests } = mockStore(
      { archive: { catalog: [movie], logs, watchlist: [movie.id] }, revision: 1 },
      { saved: false, movieId: movie.id, removedMovie, revision: 2 },
    );
    await store.refresh();
    await store.saveWatchlist(movie, false);
    assert.deepEqual(store.getSnapshot().archive, { catalog: removedMovie ? [] : [movie], logs, watchlist: [] });
    assert.deepEqual(requests[1].body, { movieId: movie.id, saved: false, revision: 1 });
  }
});

test("저장 충돌 후 다른 기기에서 바꾼 기록을 새로 읽어도 편집 중인 초안이 덮어쓰지 않는다", async () => {
  const otherEdit = { ...log, themes: { story: 4 } };
  const conflict = Object.assign(new Error("최신 기록을 불러오세요."), { status: 409 });
  const { store, requests } = mockStore(stored, conflict,
    { archive: { ...stored.archive, logs: [otherEdit] }, revision: 3 });
  await store.refresh();
  const draft = { ...log, review: "수정" };
  assert.equal(await store.saveRecord(movie, draft, log), false);
  assert.equal(store.getSnapshot().error, conflict.message);
  assert.deepEqual(store.getSnapshot().archive.logs, [log]);
  await store.refresh();
  assert.equal(await store.saveRecord(movie, draft, log), false);
  assert.deepEqual(store.getSnapshot().archive.logs, [otherEdit]);
  assert.equal(requests.length, 3);
});

test("빠르게 두 번 저장해도 한 번만 전송하고 이전 버전의 조회는 무시한다", async () => {
  const { store, requests } = mockStore(empty, { movie, log, revision: 1 }, empty);
  await store.refresh();
  const first = store.saveRecord(movie, log);
  const second = store.saveRecord(movie, log);
  assert.deepEqual(await Promise.all([first, second]), [true, false]);
  await store.refresh();
  assert.deepEqual(store.getSnapshot().archive.logs, [log]);
  assert.equal(requests.length, 3);
});

test("토큰 갱신 전의 지연 조회, 로그아웃 뒤의 지연 저장 응답을 무시한다", async () => {
  const { store, requests } = mockStore(stored, empty, { log, movie, revision: 1 });
  const previous = store.refresh();
  store.setAccessToken("refreshed");
  await previous;
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests[1].token, "refreshed");
  assert.deepEqual(store.getSnapshot().archive, empty.archive);
  const saving = store.saveRecord(movie, log);
  store.stop();
  assert.equal(await saving, false);
  assert.equal(requests[2].signal.aborted, true);
  assert.deepEqual(store.getSnapshot().archive, empty.archive);
});

test("응답 유실 시 성공으로 간주하지 않고 재조회로 같은 기록의 중복 생성을 막는다", async () => {
  const { store, requests } = mockStore(empty, new Error("offline"), stored);
  await store.refresh();
  assert.equal(await store.saveRecord(movie, log), false);
  assert.ok(store.getSnapshot().error);
  assert.deepEqual(store.getSnapshot().archive.logs, []);
  await store.refresh();
  assert.equal(await store.saveRecord(movie, log), false);
  assert.deepEqual(store.getSnapshot().archive.logs, [log]);
  assert.equal(requests.length, 3);
});

test("검색 결과에 붙은 부가값은 제외하고 저장된 감독과 상영시간을 보존한다", () => {
  const searchResult = { ...movie, poster: null, runtime: null, director: null, detailLoaded: false, rank: 5 };
  assert.deepEqual(toArchiveMovie(searchResult, [movie]), movie);
  const normalized = toArchiveMovie(searchResult, []);
  assert.equal(normalized.poster, "/images/poster-placeholder.svg");
  assert.equal("rank" in normalized, false);
});

test("관람일지의 서울 자정과 윤년·월 경계, 관람일 미정, 미래 날짜를 구분한다", () => {
  assert.equal(seoulDate(0, Date.parse("2026-12-31T15:00:00Z")), "2027-01-01");
  assert.equal(seoulDate(-1, Date.parse("2026-12-31T15:00:00Z")), "2026-12-31");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(calendarCells("2024-02").filter(Boolean).length, 29);
  assert.equal(calendarCells("2026-02").length, 28);
  assert.equal(validViewingDate("", "2026-03-01"), true);
  assert.equal(validViewingDate("2026-02-29", "2026-03-01"), false);
  assert.equal(validViewingDate("2026-03-02", "2026-03-01"), false);
});

test("컬렉션은 재관람을 한 편으로 묶고 날짜 미정인 기록도 감상으로 찾는다", () => {
  const rewatch = { ...log, id: "2", watchedOn: "", review: "새로운 감상", createdAt: "2026-03-02T08:00:00Z" };
  const archive: PersonalArchive = { ...stored.archive, logs: [log, rewatch] };
  const rows = collectionRows(archive, "watched", false);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].log?.id, log.id);
  assert.equal(collectionRows(archive, "recorded", false)[0].log?.id, rewatch.id);
  assert.equal(matchesQuery(movie, rows[0].entries, "새로운 감상"), true);
  assert.equal(matchesQuery(movie, rows[0].entries, "cinema"), true);
  assert.equal(matchesQuery(movie, rows[0].entries, "없는 영화"), false);
});

test("영어로 장르를 찾아도 기기에 저장한 장르와 사용자 감상을 바꾸지 않는다", () => {
  const translate = getTranslator("en");
  const entries = [{ ...log, review: "저장" }];
  assert.equal(matchesQuery(movie, entries, "DRAMA", translate), true);
  assert.equal(matchesQuery(movie, entries, "드라마", translate), true);
  assert.equal(matchesQuery(movie, entries, "Save", translate), false);
  assert.deepEqual(movie.genres, ["드라마"]);
  assert.equal(entries[0].review, "저장");
});

test("별점 비교는 현재 영화와 미평가를 빼고 재관람의 최근 점수·감상만 비교한다", () => {
  const archive = {
    catalog: [movie, { ...movie, id: "11" }, { ...movie, id: "12" }],
    logs: [
      log,
      { ...log, id: "earlier", movieId: "11" },
      { ...log, id: "recent", movieId: "11", rating: 4.4, review: "다시 보니 더 좋았다" },
      { ...log, id: "unrated", movieId: "12", rating: null },
    ],
    watchlist: [],
  };
  const peers = indexRatingPeers(archive, movie.id);
  assert.deepEqual([...peers.keys()], [44]);
  assert.deepEqual(peers.get(44)?.map(item => item.log.review), ["다시 보니 더 좋았다"]);
});
