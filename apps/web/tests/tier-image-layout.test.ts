import assert from "node:assert/strict";
import { test } from "node:test";
import { layoutTierImage, wrapText } from "../src/lib/tier-image-layout";

// Every character is as wide as the font size, which keeps the expected lines easy to read.
const measure = (text: string, fontSize: number) => Array.from(text).length * fontSize;
const contentWidth = 984;
const maxPosterWidth = 200;
const rank = (name: string, movieCount: number) => ({ name, movieCount });

test("wraps between words and breaks a word that is too long for one line", () => {
  const measureAt = (text: string) => measure(text, 10);
  assert.deepEqual(wrapText("진짜 재밌었던 영화", 80, measureAt), ["진짜 재밌었던", "영화"]);
  assert.deepEqual(wrapText("가나다라마바사", 30, measureAt), ["가나다", "라마바", "사"]);
});

test("short rank names get a narrow column and written names a wider one", () => {
  const short = layoutTierImage({ rows: [rank("S", 2), rank("A", 0)], contentWidth, availableHeight: 1000, maxPosterWidth, measure });
  const written = layoutTierImage({ rows: [rank("인생 영화", 2)], contentWidth, availableHeight: 1000, maxPosterWidth, measure });
  assert.equal(short.rankWidth, 124);
  assert.equal(written.rankWidth, 240);
});

test("an empty rank keeps its row", () => {
  const layout = layoutTierImage({ rows: [rank("S", 0), rank("F", 0)], contentWidth, availableHeight: 1000, maxPosterWidth, measure });
  assert.equal(layout.rows.length, 2);
  assert.ok(layout.rows.every(row => row.height > 0));
});

test("posters shrink so that every row fits", () => {
  const rows = Array.from({ length: 7 }, (_, index) => rank(String(index), 12));
  const layout = layoutTierImage({ rows, contentWidth, availableHeight: 1000, maxPosterWidth, measure });
  assert.ok(layout.height <= 1000);
  assert.ok(layout.posterWidth < maxPosterWidth);
});

test("a list too full for the smallest posters gets taller instead of being cut off", () => {
  const rows = Array.from({ length: 20 }, () => rank("S", 100));
  const layout = layoutTierImage({ rows, contentWidth, availableHeight: 1000, maxPosterWidth, measure });
  assert.ok(layout.height > 1000);
  assert.equal(layout.height, layout.rows.reduce((sum, row) => sum + row.height, 0));
});

test("a few movies get the largest posters, four to a line", () => {
  const layout = layoutTierImage({ rows: [rank("S", 4), rank("A", 0)], contentWidth, availableHeight: 1000, maxPosterWidth, measure });
  assert.equal(layout.posterWidth, maxPosterWidth);
  assert.equal(layout.postersPerLine, 4);
});
