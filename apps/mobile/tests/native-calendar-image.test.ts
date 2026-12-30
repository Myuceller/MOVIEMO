import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog, ArchiveMovie } from "@moviemo/types";
import { summarizeCalendar } from "../src/archive/calendar-image";
import { calendarWeeks } from "../src/archive/model";
import {
  fetchUpdatedPosterCandidates,
  getPosterCandidates,
  getPosterUri,
} from "../src/archive/poster-sources";

function movie(id: string): ArchiveMovie {
  return {
    id, title: "영화 " + id, originalTitle: "", year: 2026, genres: [], poster: "", source: "tmdb",
    rating: 4, runtime: null, director: null, description: "", detailLoaded: false,
  };
}

function record(movieId: string, watchedOn: string, rating: number | null): ArchiveLog {
  return {
    id: movieId + watchedOn, movieId, watchedOn, rating, createdAt: watchedOn + "T10:00:00.000Z",
    review: "", themes: {}, spoiler: false,
  };
}

const month = "2026-08";
const catalog = new Map(["a", "b", "c", "d", "e"].map(id => [id, movie(id)]));

const origin = "https://calendar.test";
const poster = "https://image.tmdb.org/t/p/w500/example.jpg";
const thumbnail = "https://image.tmdb.org/t/p/w185/example.jpg";

test("달력 포스터는 TMDB 원본 실패 시 작은 크기로 재시도하고, 앱 상대경로는 기존 서버에서 읽는다", () => {
  assert.deepEqual(getPosterCandidates(poster, origin), [poster, thumbnail]);
  assert.deepEqual(getPosterCandidates(thumbnail, origin), [thumbnail]);
  assert.equal(getPosterUri("/images/perfect-days.jpg", origin), origin + "/images/perfect-days.jpg");
  assert.deepEqual(getPosterCandidates("/images/poster-placeholder.svg", origin), []);
  assert.deepEqual(getPosterCandidates("http://outside.test/poster.jpg", origin), []);
  assert.deepEqual(getPosterCandidates("/images/../example.png", origin), []);
});

test("기록에 저장된 포스터가 없어도 상세 조회에서 복구하며 같은 영화를 다시 조회하지 않는다", async context => {
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return Response.json({ data: { id: "42", poster } });
  });
  const stored = { ...movie("42"), poster: "/images/poster-placeholder.svg" };
  const signal = new AbortController().signal;
  assert.deepEqual(await fetchUpdatedPosterCandidates(stored, origin, signal), [poster, thumbnail]);
  assert.equal(stored.poster, "/images/poster-placeholder.svg");
  assert.deepEqual(await fetchUpdatedPosterCandidates({ ...stored, poster }, origin, signal), []);
  assert.deepEqual(await fetchUpdatedPosterCandidates({ ...stored, source: "sample" }, origin, signal), []);
  assert.deepEqual(requests, [origin + "/api/movies/42"]);
});

test("다른 영화의 상세 응답은 사용하지 않고, 요청이 끊어지면 대기를 끝낸다", async context => {
  context.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/43")) return Response.json({ data: { id: "1", poster } });
    return new Promise<Response>(() => {});
  });
  const controller = new AbortController();
  assert.deepEqual(await fetchUpdatedPosterCandidates(movie("43"), origin, controller.signal), []);
  const pending = fetchUpdatedPosterCandidates(movie("44"), origin, controller.signal);
  controller.abort();
  await assert.rejects(pending, /취소/);
});

test("기록 없이도 일요일부터 토요일까지 4~6주가 달력과 저장 이미지에 모두 남는다", () => {
  for (const [month, weekCount] of [["2026-02", 4], ["2026-12", 5], ["2026-08", 6]] as const) {
    const weeks = calendarWeeks(month);
    const image = summarizeCalendar({ month, logs: [], catalog, coverByDay: new Map() });
    assert.equal(weeks.length, weekCount);
    assert.ok(weeks.every(week => week.length === 7));
    const dateNumbers = weeks.map(week => week.map(day => day ? Number(day.slice(-2)) : null));
    assert.deepEqual(image.weeks.map(week => week.map(cell => cell?.day ?? null)), dateNumbers);
  }
  const december = calendarWeeks("2026-12");
  assert.equal(december[0][2], "2026-12-01");
  assert.equal(december[2][6], "2026-12-19");
  assert.equal(december[4][4], "2026-12-31");
});

test("6주 달력은 선택한 대표 기록의 0점과 같은 날 추가 관람 수를 유지한다", () => {
  const cover = record("a", "2026-08-01", 0);
  const logs = [
    cover, record("b", "2026-08-01", 4.8), record("a", "2026-08-03", 4.8),
    record("b", "2026-08-04", 4.8), record("c", "2026-09-01", 5),
  ];
  const summary = summarizeCalendar({ month, logs, catalog, coverByDay: new Map([[cover.watchedOn, cover]]) });
  assert.equal(summary.weeks.length, 6);
  assert.equal(summary.englishMonth, "August");
  assert.equal(summary.count, 2);
  assert.deepEqual(summary.weeks[0][6], { day: 1, movie: catalog.get("a"), rating: 0, extraCount: 1 });
  assert.deepEqual(summary.top, { rating: 4.8, count: 2, movies: [catalog.get("b"), catalog.get("a")] });
});

test("최고작은 미평가만 있으면 생략하며 동점이 많으면 최근 4편과 전체 수를 제공한다", () => {
  const input = { month, catalog, coverByDay: new Map() };
  const first = record("a", "2026-08-01", null);
  assert.equal(summarizeCalendar({ ...input, logs: [first] }).top, null);
  const logs = Array.from(catalog.keys(), (id, index) => record(id, "2026-08-0" + (index + 1), 0));
  assert.equal(summarizeCalendar({ ...input, logs: [logs[0]] }).top?.movies[0].title, "영화 a");
  const { top } = summarizeCalendar({ ...input, logs });
  assert.equal(top?.count, 5);
  assert.equal(top?.rating, 0);
  assert.deepEqual(top?.movies.map(item => item.id), ["e", "d", "c", "b"]);
});
