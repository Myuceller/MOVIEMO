import assert from "node:assert/strict";
import { test } from "node:test";
import type { FilmLog } from "@moviemo/domain";
import { buildTasteInsightsFromLatestLogs } from "@moviemo/domain/taste-insights";
import type { ArchiveMovie, DiscoveryList } from "@moviemo/types";
import { figureCard, getCatalogReleaseLabel, listPreview, watchedPercent } from "../src/discovery-model";

test("영화가 공개되는 지역과 화면 언어는 독립적으로 바꿀 수 있다", () => {
  assert.equal(getCatalogReleaseLabel("auto", "ko"), "내 지역 공개작");
  assert.match(getCatalogReleaseLabel("auto", "en"), /your region/i);
  assert.equal(getCatalogReleaseLabel("US", "ko"), "미국 공개작");
  assert.match(getCatalogReleaseLabel("US", "en"), /United States/);
  assert.equal(getCatalogReleaseLabel("KR", "ko"), "국내 공개작");
  assert.match(getCatalogReleaseLabel("KR", "en"), /Korea/);
});

test("취향 미리보기는 실제 장르 순위와 공동 최고점 영화 세 편, 나머지 편수를 보여준다", () => {
  const catalog: ArchiveMovie[] = ["SF", "SF", "SF", "SF", "코미디", "코미디"].map((genre, index) => ({
    id: String(index), title: "영화" + index, originalTitle: "", year: 2026, genres: [genre], rating: null,
    director: null, runtime: null, detailLoaded: false, description: "", source: "tmdb", poster: "poster.jpg",
  }));
  const logs: FilmLog[] = catalog.map(movie => ({
    id: "log" + movie.id, movieId: movie.id, rating: movie.genres[0] === "SF" ? 5 : 3, userId: "local",
    watchedOn: "", createdAt: "", themes: {}, review: "", spoiler: false,
  }));
  const { insights } = buildTasteInsightsFromLatestLogs(catalog, logs);
  const rank = insights.find(insight => insight.id === "rank");
  const best = insights.find(insight => insight.id === "best");
  assert.ok(rank && best);
  assert.deepEqual(figureCard(rank), { title: "좋아한 순", lines: ["1위 SF", "2위 코미디"] });
  const card = figureCard(best);
  assert.equal(card.title, "5.0점 · 4편");
  assert.deepEqual(card.lines, ["영화0", "영화1", "영화2", "외 1편"]);
});

function discoveryList(id: string, kind: DiscoveryList["kind"]): DiscoveryList {
  return {
    id, kind, title: id, description: "", ownerName: "", itemCount: 12, posters: [],
    watchedCount: 0, likedCount: 0, saved: false,
  };
}

test("발견 리스트는 추천, 감독, 회원 순으로 중복 없이 골라 모바일 첫 칸에 추천을 보여준다", () => {
  const director = discoveryList("감독", "director");
  const award = discoveryList("수상작", "award");
  const member = discoveryList("회원", "member");
  const overview = { recommended: [award], curated: [director, award], members: [member], saved: [] };
  assert.deepEqual(listPreview(overview), [award, director, member]);
  assert.deepEqual(listPreview({ ...overview, recommended: [] }), [director, member, award]);
  assert.deepEqual(listPreview({ recommended: [], curated: [], members: [], saved: [award] }), []);
});

test("관람률은 첫 기록과 완주를 구별하며 반올림만으로 0%나 100%가 되지 않는다", () => {
  assert.equal(watchedPercent(0, 0), 0);
  assert.equal(watchedPercent(0, 1000), 0);
  assert.equal(watchedPercent(1, 1000), 1);
  assert.equal(watchedPercent(2, 3), 67);
  assert.equal(watchedPercent(999, 1000), 99);
  assert.equal(watchedPercent(1000, 1000), 100);
});
