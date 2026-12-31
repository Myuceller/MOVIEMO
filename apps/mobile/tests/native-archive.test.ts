import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { getRecordDeletionDetails } from "@moviemo/domain/personal-archive";
import type { ArchiveLog, ArchiveMovie, ArchiveResponse, PersonalArchive } from "@moviemo/types";
import {
  archiveSessionKey,
  calendarCells,
  collectionRows,
  indexRatingPeers,
  matchesQuery,
  matchesDiscoveryQuery,
  seoulDate,
  shiftMonth,
  toArchiveMovie,
  validViewingDate,
} from "../src/archive/model";
import { createArchiveStore } from "../src/archive/store";
import { isFirstGuestRecord } from "../src/archive/record-model";
import { averageRating, type ArchiveOverview } from "../src/archive/overview";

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
  return mockArchive(false, responses);
}

function mockArchive(startWithOverview: boolean, responses: unknown[]) {
  const requests: { path: string; token: string; method: string; body: unknown; signal: AbortSignal }[] = [];
  const request: Request = async <T>(path: string, token: string, options: Parameters<Request>[2]) => {
    requests.push({ path, token, method: options.method ?? "GET", body: options.body, signal: options.signal });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response as T;
  };
  return { store: createArchiveStore(request, "test-token", undefined, startWithOverview), requests };
}

function summary(count: number, revision = stored.revision): ArchiveOverview {
  const ids = Array.from({ length: count }, (_, index) => String(index + 1));
  return {
    revision,
    hero: { cards: [], monthlyCount: 0, monthPosters: [], ratedCount: count },
    watchedRatings: ids.map(id => [id, 4.3]),
    watchlistIds: ["other"],
    firstWatchedMovies: ids.slice(0, 15).map(id => ({ ...movie, id })),
  };
}

function waitForRead(store: ReturnType<typeof createArchiveStore>) {
  return new Promise<void>(resolve => {
    if (!store.getSnapshot().loading) return resolve();
    const unsubscribe = store.subscribe(() => {
      if (store.getSnapshot().loading) return;
      unsubscribe();
      resolve();
    });
  });
}

for (const count of [10, 1000]) {
  test(`회원 ${count}편 첫 조회·복귀는 요약, 편집은 한 편, 컬렉션은 한 번만 전체 조회한다`, async () => {
    const overview = summary(count);
    const { store, requests } = mockArchive(true, [overview, overview, stored, stored, overview]);
    await store.refresh();
    assert.equal(store.getSnapshot().overview?.watchedRatings.length, count);
    assert.equal(store.getSnapshot().archive.logs.length, 0);
    assert.equal(await store.saveRecord(movie, log), false);
    await store.revalidate();
    store.selectMovie(movie.id);
    await waitForRead(store);
    assert.deepEqual(store.getSnapshot().archive.logs, [log]);
    assert.deepEqual(store.getSnapshot().archive.watchlist, ["other"]);
    store.requireFullArchive();
    store.requireFullArchive();
    await waitForRead(store);
    assert.equal(store.getSnapshot().overview, undefined);
    await store.revalidate();
    assert.deepEqual(requests.map(item => item.path), [
      "/api/archive/discovery?view=preview", "/api/archive/discovery?view=preview", "/api/archive/log?movieId=10",
      "/api/archive", "/api/archive/discovery?view=preview",
    ]);
  });
}

test("요약 서버가 없으면 전체 경로로 복구하고 인증 오류에는 재요청하지 않는다", async () => {
  const oldServer = mockArchive(true, [Object.assign(new Error("missing"), { status: 404 }), stored]);
  await oldServer.store.refresh();
  assert.deepEqual(oldServer.store.getSnapshot().archive, stored.archive);
  const denied = mockArchive(true, [Object.assign(new Error("unauthorized"), { status: 401 })]);
  await denied.store.refresh();
  assert.equal(denied.requests.length, 1);
  assert.equal(denied.store.getSnapshot().revision, null);
});

test("다른 기기에서 기록을 바꾸면 버전이 다른 요약과 영화별 기록을 합치지 않는다", async () => {
  const { store, requests } = mockArchive(true, [summary(10, 1), stored, stored]);
  await store.refresh();
  store.selectMovie(movie.id);
  await waitForRead(store);
  assert.equal(requests.at(-1)?.path, "/api/archive");
  assert.equal(store.getSnapshot().overview, undefined);
  assert.deepEqual(store.getSnapshot().archive, stored.archive);
});

test("편집을 닫고 복귀한 경우 다른 기기의 찜 변경만 받고 닫은 영화는 재조회하지 않는다", async () => {
  const updated = { ...summary(10, 3), watchlistIds: ["added"] };
  const { store, requests } = mockArchive(true, [summary(10), stored, updated]);
  await store.refresh();
  store.selectMovie(movie.id);
  await waitForRead(store);
  store.clearSelection();
  await store.revalidate();
  assert.equal(requests.length, 3);
  assert.equal(store.getSnapshot().revision, 3);
  assert.deepEqual(store.getSnapshot().archive.watchlist, ["added"]);
  assert.equal(store.getSnapshot().historyMovieId, undefined);
});

test("게스트의 첫 관람 안내는 찜과 저장 실패 뒤에도 남고, 저장한 기록을 수정하거나 다시 열면 나오지 않는다", async () => {
  const guest = { is_anonymous: true };
  const { store } = mockStore(
    empty,
    { saved: true, movieId: movie.id, movie, removedMovie: false, revision: 1 },
    new Error("offline"),
    { log, movie, revision: 2 },
  );
  assert.equal(isFirstGuestRecord(guest, store.getSnapshot()), false);
  await store.refresh();
  assert.equal(isFirstGuestRecord(undefined, store.getSnapshot()), false);
  assert.equal(isFirstGuestRecord({ is_anonymous: false }, store.getSnapshot()), false);

  await store.saveWatchlist(movie, true);
  assert.equal(isFirstGuestRecord(guest, store.getSnapshot()), true);
  assert.equal(await store.saveRecord(movie, log), false);
  const beforeRetry = store.getSnapshot();
  assert.equal(await store.saveRecord(movie, log), true);
  assert.equal(isFirstGuestRecord(guest, beforeRetry), true);
  assert.equal(isFirstGuestRecord(guest, store.getSnapshot()), false);

  const reopened = mockStore(stored).store;
  await reopened.refresh();
  assert.equal(isFirstGuestRecord(guest, reopened.getSnapshot()), false);
});

test("발견에서 다른 영화의 별점 없는 관람도 첫 기록 안내 여부에 반영한다", async () => {
  const guest = { is_anonymous: true };
  for (const count of [0, 1]) {
    const overview = summary(count, 0);
    if (count) overview.watchedRatings = [["other", null]];
    const { store } = mockArchive(true, [overview, empty]);
    await store.refresh();
    store.selectMovie(movie.id);
    await waitForRead(store);
    assert.equal(store.getSnapshot().archive.logs.length, 0);
    assert.equal(isFirstGuestRecord(guest, store.getSnapshot()), count === 0);
  }
});

test("한 편 저장 후 최신 요약을 불러오고 완료되지 않은 저장은 성공으로 처리하지 않는다", async () => {
  const updated = summary(10, 3);
  const { store, requests } = mockArchive(true, [
    summary(10), stored, { log, movie, revision: 3 }, updated, new Error("offline"),
  ]);
  await store.refresh();
  store.selectMovie(movie.id);
  await waitForRead(store);
  assert.equal(await store.saveRecord(movie, log, log), true);
  store.clearSelection();
  await waitForRead(store);
  assert.equal(store.getSnapshot().overview?.revision, 3);
  assert.equal(await store.saveWatchlist(movie, true), false);
  assert.ok(store.getSnapshot().error);
  assert.equal(requests.filter(request => request.path === "/api/archive").length, 0);
});

test("기록이 저장되고 요약 갱신만 실패해도 찜에서 빠진 영화가 본 영화에 남는다", async () => {
  const initial = { ...summary(0), watchlistIds: [movie.id] };
  const first = { archive: { ...empty.archive, watchlist: [movie.id] }, revision: 2 };
  const { store } = mockArchive(true, [initial, first, { movie, log, revision: 3 }, new Error("offline")]);
  await store.refresh();
  store.selectMovie(movie.id);
  await waitForRead(store);
  assert.equal(await store.saveRecord(movie, log), true);
  await waitForRead(store);
  const current = store.getSnapshot();
  assert.ok(current.error);
  assert.equal(current.revision, 3);
  assert.deepEqual(current.archive.watchlist, []);
  assert.deepEqual(current.overview?.watchedRatings, [[movie.id, log.rating]]);
  assert.equal(current.overview?.firstWatchedMovies[0].id, movie.id);
});

test("같은 날 본 재관람을 구분하고 선택한 회차만 서버에서 삭제한다", async () => {
  const second = { ...log, id: "view-2", review: "재관람", rating: 0, createdAt: "2026-02-09T12:00:00.000Z" };
  const logs = [log, second];
  const details = getRecordDeletionDetails(logs, second, getTranslator("ko"));
  assert.equal(details.summary, "2회차 · 2026-02-09 · ★ 0.0");
  const { store, requests } = mockStore(
    { ...stored, archive: { ...stored.archive, logs } },
    { revision: 3, logId: second.id, movieId: movie.id, removedMovie: false },
    { revision: 4, logId: log.id, movieId: movie.id, removedMovie: true },
  );
  await store.refresh();
  assert.equal(await store.deleteRecord(second), true);
  assert.equal(requests[1].method, "DELETE");
  assert.equal(requests[1].path, "/api/archive/log");
  assert.deepEqual(requests[1].body, { logId: second.id, movieId: movie.id, revision: 2 });
  assert.deepEqual(store.getSnapshot().archive, stored.archive);
  assert.equal(await store.deleteRecord(second), false);
  assert.equal(requests.length, 2);
  assert.equal(await store.deleteRecord(log), true);
  assert.deepEqual(store.getSnapshot().archive, empty.archive);
});

test("기기 저장 모드는 계정으로 전송하지 않고 다른 회차와 찜을 보존한다", async () => {
  const second = { ...log, id: "view-2" };
  let device: ArchiveResponse = {
    revision: 2, archive: { ...stored.archive, logs: [log, second], watchlist: [movie.id] },
  };
  const store = createArchiveStore(async () => assert.fail("서버 요청 금지"), undefined, {
    read: async () => device,
    write: async next => { device = next; },
  });
  await store.refresh();
  assert.equal(await store.deleteRecord(log), true);
  assert.deepEqual(device.archive.logs, [second]);
  assert.equal(await store.deleteRecord(second), true);
  assert.deepEqual(device, { revision: 4, archive: { catalog: [movie], logs: [], watchlist: [movie.id] } });
});

test("바뀐 기록, 응답 유실, 다른 회차 응답을 삭제 완료로 처리하지 않는다", async () => {
  const { store, requests } = mockStore(stored, new Error("offline"), {
    logId: "wrong-id", movieId: movie.id, revision: 3, removedMovie: true,
  });
  await store.refresh();
  assert.equal(await store.deleteRecord({ ...log, review: "오래된 기록" }), false);
  assert.equal(requests.length, 1);
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(await store.deleteRecord(log), false);
    assert.deepEqual(store.getSnapshot().archive, stored.archive);
    assert.equal(store.getSnapshot().revision, stored.revision);
    assert.ok(store.getSnapshot().error);
  }
  assert.equal(requests.length, 3);
});

test("마지막 회차 삭제 뒤 요약 갱신만 실패해도 본 영화와 평가 수에서 빠진다", async () => {
  const { store } = mockArchive(true, [
    summary(10), stored,
    { logId: log.id, movieId: movie.id, removedMovie: true, revision: 3 },
    new Error("offline"),
  ]);
  await store.refresh();
  store.selectMovie(movie.id);
  await waitForRead(store);
  assert.equal(await store.deleteRecord(log), true);
  await waitForRead(store);
  const current = store.getSnapshot();
  assert.equal(current.revision, 3);
  assert.equal(current.overview?.hero.ratedCount, 9);
  assert.equal(current.overview?.watchedRatings.some(([id]) => id === movie.id), false);
  assert.equal(current.overview?.firstWatchedMovies.some(item => item.id === movie.id), false);
});

test("늦은 요약이 컬렉션 전체 조회의 결과를 덮지 않는다", async () => {
  let resolve!: (value: ArchiveOverview) => void;
  const pending = new Promise<ArchiveOverview>(finish => { resolve = finish; });
  const { store, requests } = mockArchive(true, [pending, stored]);
  const loading = store.refresh();
  store.requireFullArchive();
  await waitForRead(store);
  resolve(summary(1000));
  await loading;
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(store.getSnapshot().overview, undefined);
  assert.deepEqual(store.getSnapshot().archive, stored.archive);
});

test("발견 검색은 원제·감독까지, 컬렉션은 감상문과 장르까지 대조하고 평균에 0점을 포함한다", () => {
  assert.equal(matchesDiscoveryQuery(movie, " 김감독 "), true);
  assert.equal(matchesDiscoveryQuery(movie, "CINEMA"), true);
  assert.equal(matchesDiscoveryQuery(movie, "드라마"), false);
  assert.equal(matchesDiscoveryQuery(movie, "석양"), false);
  assert.equal(matchesQuery(movie, [log], "석양"), true);
  assert.equal(averageRating([["1", 0], ["2", 5], ["3", null]]), 2.5);
});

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

test("같은 ID의 게스트가 회원이 되거나 서버·프로젝트·계정이 바뀌면 저장소와 초안을 분리한다", () => {
  const origin = "https://movie.example";
  const project = "https://auth.example";
  const member = { id: "user", is_anonymous: false };
  const key = archiveSessionKey(origin, project, member);
  assert.equal(archiveSessionKey(origin, project, { id: member.id }), key);
  assert.notEqual(archiveSessionKey(origin, project, { ...member, is_anonymous: true }), key);
  assert.notEqual(archiveSessionKey(origin, project, { id: "another" }), key);
  assert.notEqual(archiveSessionKey(origin, project, undefined), key);
  assert.notEqual(archiveSessionKey(origin, "https://other.example", member), key);
  assert.notEqual(archiveSessionKey("https://other.example", project, member), key);
});
