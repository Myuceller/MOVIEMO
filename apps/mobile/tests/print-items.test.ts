import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog, ArchiveMovie, PersonalArchive } from "@moviemo/types";
import { canCapturePaper, printItems, printLayout, printPage } from "../src/print-items";

function film(id: string): ArchiveMovie {
  return {
    id, title: id, originalTitle: id, year: 2026, genres: [], rating: null, poster: "",
    description: "", director: null, runtime: null, source: "sample", detailLoaded: true,
  };
}

function viewing(id: string, rating: number | null, changes: Partial<ArchiveLog> = {}): ArchiveLog {
  return {
    id, movieId: id, rating, watchedOn: "", createdAt: "2026-01-01", themes: {}, review: "", spoiler: false,
    ...changes,
  };
}

const archive: PersonalArchive = {
  catalog: ["first", "second", "third", "fourth"].map(film),
  watchlist: [],
  logs: [
    viewing("first", 5, { themes: { ost: 4 } }),
    viewing("second", 4.5, { themes: { ost: 2 } }),
    viewing("third", null, { tier: "A", themes: { ost: 4 } }),
    viewing("fourth", 4, { tier: "F" }),
    viewing("first", 2, { id: "rewatched", createdAt: "2026-12-22" }),
    viewing("missing", 5),
  ],
};

test("프린트는 같은 영화의 최근 평가만 사용하고 선택한 기준의 평가가 없는 영화는 뺀다", () => {
  const overall = printItems(archive, "rating", "overall");
  assert.deepEqual(overall.map(item => item.score), [4.5, 4, 2]);
  const ost = printItems(archive, "rating", "ost");
  assert.deepEqual(ost.map(item => item.movie.id), ["third", "second"]);
  assert.deepEqual(printItems(archive, "rating", "direction"), []);
});

test("지정한 티어가 자동 분류보다 우선하고 별점이 없어도 직접 정한 티어는 인쇄한다", () => {
  const tiers = printItems(archive, "tier", "overall");
  assert.deepEqual(tiers.map(item => [item.movie.id, item.tier, item.score]), [
    ["second", "S", 4.5], ["third", "A", null], ["first", "C", 2], ["fourth", "F", 4],
  ]);
});

test("여러 장으로 나누면 순번이 이어지고, 기록 수가 줄어도 마지막 장을 벗어나지 않는다", () => {
  const items = Array.from({ length: 19 }, (_, index) => ({
    ...printItems(archive, "rating", "overall")[0], movie: film("movie-" + index),
  }));
  const sheets = [1, 2, 3].map(page => printPage(items, page));
  assert.deepEqual(sheets.flatMap(sheet => sheet.rows), items);
  assert.deepEqual(sheets.map(sheet => sheet.offset), [0, 8, 16]);
  assert.equal(printPage(items, 8).page, 3);
  assert.equal(printPage(items.slice(0, 2), 3).page, 1);
});

test("한 장으로 전환하면 이전 페이지와 관계없이 19편을 처음부터 끝까지 출력한다", () => {
  const first = printItems(archive, "rating", "overall")[0];
  const items = Array.from({ length: 19 }, (_, index) => ({ ...first, movie: film(String(index)) }));
  assert.equal(printLayout(items.length, 312, 3).fitsOneSheet, true);
  assert.deepEqual(printPage(items, 2, "single"), { page: 1, count: 1, offset: 0, rows: items });
});

test("1,001편은 여러 장으로 나눠도 마지막 한 편까지 순서대로 모두 출력한다", () => {
  const first = printItems(archive, "rating", "overall")[0];
  const items = Array.from({ length: 1001 }, (_, index) => ({ ...first, movie: film(String(index)) }));
  assert.equal(printLayout(items.length, 312, 3).fitsOneSheet, false);
  const { count } = printPage(items, 1);
  const sheets = Array.from({ length: count }, (_, index) => printPage(items, index + 1));
  assert.deepEqual(sheets.flatMap(sheet => sheet.rows), items);
  assert.equal(sheets.at(-1)?.offset, 1000);
});

test("실제 종이를 픽셀로 환산해 전체 용량과 최대 세로 길이를 모두 검사한다", () => {
  assert.equal(canCapturePaper(300, 5000, 2), true);
  assert.equal(canCapturePaper(300, 5000, 3), false);
  assert.equal(canCapturePaper(150, 8000, 2), true);
  assert.equal(canCapturePaper(150, 8001, 2), false);
  assert.equal(canCapturePaper(0, 50, 2), false);
  assert.equal(canCapturePaper(300, Number.NaN, 2), false);
});
