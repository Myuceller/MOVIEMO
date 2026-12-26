import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chooseNewGenres, chooseSeeds, describeBasis, describeReason, describeShortReason, directionParticle, isReadableName,
  mixRecommendationsForDay, rankRecommendations, summarizeCategories, takePage, toCrewRequests,
} from "../src/lib/movie-recommendation";
import type { FilmLog } from "../src/lib/scene-model";
import type { Movie } from "../src/types/movie";
import type { CrewWorks } from "../src/types/recommendation";

const log = (movieId: string, rating: number | null, themes: FilmLog["themes"] = {}): FilmLog => ({
  id: movieId, userId: "viewer", movieId, rating, themes, watchedOn: "2026-12-01", review: "", spoiler: false,
  createdAt: "2026-12-01T00:00:00Z",
});
const movie = (id: string, rating = 4, genres: string[] = []): Movie => ({
  id, title: id, originalTitle: id, year: 2020, genres, rating, poster: "/poster.jpg", description: "", source: "tmdb",
});
const works = (role: CrewWorks["role"], personId: number, movies: Movie[]): CrewWorks =>
  ({ role, person: { id: personId, name: `person-${personId}` }, movies });
const canFollow = () => true;

// Story rated 4 times, direction twice, mise-en-scène once, OST never.
const logs = [
  log("1", 5, { story: 4.8, direction: 4.5 }),
  log("2", 4, { story: 4.6, direction: 4 }),
  log("3", 4, { story: 4 }),
  log("4", 3, { story: 2, visual: 4 }),
];

test("a category weighs as much as its share of the category ratings", () => {
  const categories = summarizeCategories(logs);
  assert.deepEqual(categories.map(({ key, count }) => [key, count]), [["ost", 0], ["visual", 1], ["story", 4], ["direction", 2]]);
  assert.equal(categories.find(category => category.key === "story")!.weight, 4 / 7);
  assert.equal(categories[0].average, null);
});

test("the most rated category is followed with the most films, and low scores are not followed", () => {
  const seeds = chooseSeeds(logs, canFollow);
  assert.deepEqual(seeds.map(seed => `${seed.category}:${seed.movieId}`), [
    "story:1", "story:2", "story:3", "direction:1", "direction:2", "visual:4",
  ]);
  assert.deepEqual(toCrewRequests(seeds)[0], { movieId: "1", roles: ["writer", "director"] });
});

test("without category ratings, films with a high star rating are followed", () => {
  const seeds = chooseSeeds([log("1", 4.5), log("2", 2), log("3", 3.8)], canFollow);
  assert.deepEqual(seeds, [{ movieId: "1", category: "overall", score: 4.5 }, { movieId: "3", category: "overall", score: 3.8 }]);
});

const worksByMovie = new Map([
  ["1", [works("writer", 7, [movie("both"), movie("written")]), works("director", 7, [movie("both"), movie("seen")])]],
  ["2", [works("writer", 8, [movie("other-writer")])]],
  ["4", [works("cinematographer", 9, [movie("shot")])]],
]);
const rank = () => rankRecommendations({
  seeds: chooseSeeds(logs, canFollow), worksByMovie, categories: summarizeCategories(logs),
  likedGenres: new Set<string>(), isSeen: candidate => candidate.id === "seen",
});

test("films matching more than one category come first and seen films are left out", () => {
  const ranked = rank();
  assert.equal(ranked[0].movie.id, "both");
  assert.ok(!ranked.some(item => item.movie.id === "seen"));
  assert.ok(ranked.findIndex(item => item.movie.id === "other-writer") < ranked.findIndex(item => item.movie.id === "shot"));
});

test("one person's second film waits until every other person has one", () => {
  const ids = rank().map(item => item.movie.id);
  assert.equal(ids.at(-1), "written");
});

test("explains the pick with the score and the shared role", () => {
  const [best] = rank();
  assert.deepEqual(describeReason(best, "인터스텔라"), { lead: "〈인터스텔라〉 스토리에 ", score: "4.8점", tail: "을 줬죠. 각본과 감독이 같아요." });
  assert.equal(describeShortReason(best, "라라랜드"), "〈라라랜드〉를 쓰고 만든 감독이에요.");
  const shot = rank().find(item => item.movie.id === "shot")!;
  assert.equal(describeShortReason(shot, "영화"), "〈영화〉의 촬영감독이 참여했어요.");
});

test("says which categories were weighed", () => {
  assert.deepEqual(describeBasis(summarizeCategories(logs)), { topLabel: "스토리", particle: "를", othersPhrase: "연출과 미장센도 함께 고려했어요." });
  assert.equal(describeBasis(summarizeCategories([log("1", 5)])), null);
  assert.deepEqual(["OST", "미장센", "스토리", "연출"].map(directionParticle), ["로", "으로", "로", "로"]);
});

test("new genres are ones with no records and change from day to day", () => {
  const recorded = [["드라마", "로맨스"], ["SF"]];
  const today = chooseNewGenres(recorded, 0).map(genre => genre.name);
  const tomorrow = chooseNewGenres(recorded, 1).map(genre => genre.name);
  assert.deepEqual(today, ["공포", "애니메이션"]);
  assert.deepEqual(tomorrow, ["코미디", "범죄"]);
});

test("the best films come in a different order each day but keep their order within a day", () => {
  const ranked = rank();
  const idsOn = (dayKey: string) => mixRecommendationsForDay(ranked, dayKey).map(item => item.movie.id);
  assert.deepEqual(idsOn("2026-12-22"), idsOn("2026-12-22"));
  assert.deepEqual([...idsOn("2026-12-22")].sort(), ranked.map(item => item.movie.id).sort());
  const firstPicks = new Set(Array.from({ length: 14 }, (_, day) => idsOn(`2026-12-${10 + day}`)[0]));
  assert.ok(firstPicks.size > 1, "the first pick should not be the same every day");
});

test("films beyond the mixed group stay in ranked order", () => {
  const ranked = Array.from({ length: 30 }, (_, index) => ({ ...rank()[0], movie: { ...rank()[0].movie, id: `film-${index}` } }));
  const mixed = mixRecommendationsForDay(ranked, "2026-12-22").map(item => item.movie.id);
  assert.deepEqual(mixed.slice(24), ranked.slice(24).map(item => item.movie.id));
  assert.equal(new Set(mixed.slice(0, 24)).size, 24);
});

test("pages through the list and wraps around", () => {
  assert.deepEqual(takePage([1, 2, 3, 4, 5], 0, 2), [1, 2]);
  assert.deepEqual(takePage([1, 2, 3, 4, 5], 2, 2), [5, 1]);
  assert.deepEqual(takePage([1], 3, 2), [1]);
});

test("names written only in another script are not shown", () => {
  assert.deepEqual(["크리스토퍼 놀란", "Céline Song", "J.J. Abrams", "Θίμιος Μπακατάκης", "是枝裕和"].map(isReadableName), [true, true, true, false, false]);
});
