import assert from "node:assert/strict";
import { test } from "node:test";
import { getListPage, getWatchedPercent } from "../src/lib/list-pagination";

test("감독 목록을 순서대로 12개씩 나눠도 누락되거나 중복되지 않는다", () => {
  const directors = Array.from({ length: 30 }, (_, index) => index + 1);
  const pages = [1, 2, 3].map(number => getListPage(directors, number));
  assert.deepEqual(pages.map(page => page.pageItems.length), [12, 12, 6]);
  assert.deepEqual(pages.flatMap(page => page.pageItems), directors);
  assert.equal(pages[0].totalPages, 3);
});

test("감독 949명의 목록에서 중간과 마지막 페이지로 바로 이동할 수 있다", () => {
  const lists = Array.from({ length: 949 }, (_, index) => index + 1);
  const middle = getListPage(lists, 40);
  assert.equal(middle.totalPages, 80);
  assert.equal(middle.pageItems[0], 469);
  assert.equal(middle.pageItems.at(-1), 480);
  assert.deepEqual(getListPage(lists, 80).pageItems, [949]);
});

test("수상작 79편 중 마지막 일곱 편까지 이동할 수 있다", () => {
  const movies = Array.from({ length: 79 }, (_, index) => index + 1);
  const last = getListPage(movies, 7);
  assert.equal(last.totalPages, 7);
  assert.deepEqual(last.pageItems, [73, 74, 75, 76, 77, 78, 79]);
});

test("저장 해제나 필터 변경으로 마지막 페이지가 사라지면 남은 페이지를 보여준다", () => {
  const lists = Array.from({ length: 12 }, (_, index) => index + 1);
  const remaining = getListPage(lists, 2);
  assert.equal(remaining.currentPage, 1);
  assert.equal(remaining.totalPages, 1);
  assert.deepEqual(remaining.pageItems, lists);
  assert.deepEqual(getListPage([], 7).pageItems, []);
  assert.equal(getListPage([], 7).currentPage, 1);
});

test("관람률은 정수로 반올림하고 한 편이라도 봤거나 남아 있다면 0%나 100%로 오인하지 않는다", () => {
  assert.equal(getWatchedPercent(0, 0), 0);
  assert.equal(getWatchedPercent(0, 79), 0);
  assert.equal(getWatchedPercent(3, 8), 38);
  assert.equal(getWatchedPercent(1, 250), 1);
  assert.equal(getWatchedPercent(249, 250), 99);
  assert.equal(getWatchedPercent(79, 79), 100);
});
