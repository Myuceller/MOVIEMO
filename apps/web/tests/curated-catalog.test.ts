import assert from "node:assert/strict";
import { test } from "node:test";
import { readListLocation } from "../src/lib/list-navigation";
import { getWorkspaceArchiveMode } from "../src/lib/workspace-archive";
import { workspaceAuthReturnPath } from "../src/lib/supabase/auth-return-path";
import { getAwardCompetition } from "../src/server/film-lists/competitions";
import { GET as getEditionResponse } from "../src/app/api/list-discovery/[id]/competitions/[edition]/route";
import { curatedLists } from "../src/server/film-lists/curated";
import { awardCategories, getEditionKey } from "../src/server/film-lists/award-categories";
import posterIndex from "../src/data/film-lists/posters.json";
import { movie as movieSchema } from "../src/server/archive/schema";
import { discoveryDetail, discoveryOverview, previewSource } from "../src/server/film-lists/discovery-progress";
import type { DiscoverySourceItem } from "../src/types/list-discovery";

const directoryLists = curatedLists.filter(list => !list.award || list.award.primaryId === list.id);
const listsById = new Map(curatedLists.map(list => [list.id, list]));

test("수상작과 감독별 원본 목록은 검수한 순서를 지키고 찜 가능한 영화 정보를 갖는다", () => {
  const counts = Object.fromEntries(directoryLists.map(list => [list.id, list.items.length]));
  assert.equal(listsById.size, curatedLists.length, "리스트 ID는 고유해야 한다");
  assert.deepEqual(counts, {
    oscars: 98, cannes: 79, venice: 70, berlin: 86, "blue-dragon": 47, baeksang: 63,
    "bong-joon-ho": 8, "park-chan-wook": 12, "christopher-nolan": 13,
    "hayao-miyazaki": 12, "steven-spielberg": 35, "wong-kar-wai": 10,
    "na-hong-jin": 4, "wes-anderson": 12, "greta-gerwig": 3,
    "makoto-shinkai": 6, "denis-villeneuve": 12, "lee-chang-dong": 7,
    "quentin-tarantino": 10, "sofia-coppola": 8, "hirokazu-kore-eda": 18,
    "choi-dong-hoon": 7, "david-fincher": 13, "damien-chazelle": 5,
    "mamoru-hosoda": 8, "ryoo-seung-wan": 14, "martin-scorsese": 26,
    "celine-sciamma": 5, "kim-jee-woon": 10, "guillermo-del-toro": 12,
    "james-cameron": 9, "yoon-ga-eun": 3, "alfonso-cuaron": 8,
    "akira-kurosawa": 29, "stanley-kubrick": 13, "tim-burton": 19,
  });
  for (const list of curatedLists) {
    assert.equal(readListLocation("#lists/" + list.id)?.listId, list.id);
    assert.ok(list.title.trim());
    if (directoryLists.includes(list)) assert.ok(list.description.trim());
    const movieIds = new Set<string>();
    let previousYear = Infinity;
    for (const item of list.items) {
      const { movie } = item;
      movieSchema.parse(movie);
      assert.match(movie.id, /^[1-9]\d*$/);
      if (directoryLists.includes(list)) {
        assert.ok(Object.hasOwn(posterIndex, movie.id), movie.title + " 포스터 색인");
      }
      assert.ok(!movieIds.has(movie.id), list.id + " 중복 " + movie.id);
      movieIds.add(movie.id);
      const year = list.kind === "award" ? item.awardYear : movie.year;
      assert.ok(year && year <= previousYear, movie.title + " 정렬");
      previousYear = year;
    }
  }
});

test("새 감독의 수상작도 같은 영화 ID로 관람 기록과 별점이 연결된다", () => {
  const previews = curatedLists.map(list => previewSource({ ...list, ownerName: "무비모" }));
  const overview = discoveryOverview(previews, [], {
    ratings: new Map([["129", 5], ["4935", 4.5]]),
    savedIds: new Set(),
  });
  const director = overview.curated.find(list => list.id === "hayao-miyazaki");
  assert.equal(director?.watchedCount, 2);
  assert.equal(overview.curated.find(list => list.id === "berlin")?.watchedCount, 1);
  assert.ok(overview.recommended.some(list => list.id === director?.id));
});

test("기생충 한 편의 기록이 국내외 수상작과 감독 목록에 모두 반영된다", () => {
  const previews = curatedLists.map(list => previewSource({ ...list, ownerName: "무비모" }));
  const overview = discoveryOverview(previews, [], { ratings: new Map([["496243", null]]), savedIds: new Set() });
  const watched = overview.curated.filter(list => list.watchedCount === 1);
  assert.deepEqual(watched.map(list => list.id).sort(), ["baeksang", "blue-dragon", "bong-joon-ho", "cannes", "oscars"]);
});

test("대표 부문의 모든 회차에 수상작을 한 번씩 연결하고 후보 목록과 포스터는 별도로 불러온다", () => {
  const expectedEditions: Record<string, number> = {
    oscars: 98, cannes: 70, venice: 65, berlin: 75, "blue-dragon": 37, baeksang: 22,
  };
  for (const list of directoryLists) {
    const editionKeys = new Set<string>();
    for (const winner of list.items) {
      const { competitionKey, awardYear } = winner;
      if (list.kind === "director") {
        assert.equal(competitionKey, undefined);
        continue;
      }
      assert.ok(awardYear);
      const onlyWinnerKnown = (list.id === "blue-dragon" && awardYear < 1990) ||
        (list.id === "baeksang" && awardYear < 2005);
      if (onlyWinnerKnown) {
        assert.equal(competitionKey, undefined);
        continue;
      }
      assert.ok(competitionKey, list.id + " " + awardYear);
      if (editionKeys.has(competitionKey)) continue;
      editionKeys.add(competitionKey);
      const competition = getAwardCompetition(list.id, competitionKey);
      assert.ok(competition);
      assert.equal(new URL(competition.source).protocol, "https:");
      const movieIds = new Set<string>();
      for (const movie of competition.items) {
        assert.ok(movie.title.trim());
        if (movie.movieId !== null) {
          assert.match(movie.movieId, /^[1-9]\d*$/);
          assert.ok(!movieIds.has(movie.movieId));
          movieIds.add(movie.movieId);
        }
        if (movie.posterPath) assert.match(movie.posterPath, /^\/[\w-]+\.(jpg|jpeg|webp|png)$/);
      }
      const winners = list.items.filter(item => item.competitionKey === competitionKey);
      const marked = competition.items.filter(movie => movie.won);
      assert.deepEqual(marked.map(movie => movie.movieId).sort(), winners.map(item => item.movie.id).sort());
    }
    assert.equal(editionKeys.size, expectedEditions[list.id] ?? 0);
  }
});

test("영화상별 부문에는 연기상 없이 수상한 영화만 표시하고 후보는 회차별로 구분한다", () => {
  const awards = directoryLists.filter(list => list.kind === "award");
  assert.equal(awards.length, 6);
  for (const list of awards) {
    const categories = list.award?.categories;
    assert.ok(categories);
    assert.equal(categories[0].id, list.id);
    for (const label of ["감독상", "각본상"]) {
      assert.ok(categories.some(category => category.label === label), list.id + " " + label);
    }
    for (const category of categories) {
      assert.doesNotMatch(category.label, /연기|여우|남우|배우|주연|조연/);
      const detail = listsById.get(category.id);
      assert.ok(detail && detail.items.length > 0);
      assert.equal(detail.items.length, category.itemCount);
      assert.deepEqual(detail.award, list.award);
    }
  }
  for (const category of awardCategories) {
    const list = listsById.get(category.id);
    assert.ok(list);
    const keys = new Set<string>();
    for (const edition of category.editions) {
      const key = getEditionKey(edition);
      const context = category.id + " " + key;
      assert.ok(!keys.has(key), context);
      keys.add(key);
      assert.equal(new URL(edition.source).protocol, "https:");
      const winners = edition.items.filter(movie => movie.won).map(movie => movie.movieId).sort();
      assert.ok(winners.length, context);
      const rows: DiscoverySourceItem[] = list.items.filter(item =>
        item.awardYear === edition.awardYear && item.awardEdition === edition.awardEdition
      );
      assert.deepEqual(rows.map(row => row.movie.id).sort(), winners, context);
      const competition = getAwardCompetition(category.id, key);
      if (!competition) {
        assert.ok(rows.every(row => row.competitionKey === undefined), context);
        assert.ok(edition.items.every(movie => movie.won), context);
        continue;
      }
      assert.ok(rows.every(row => row.competitionKey === key), context);
      const marked = competition.items.filter(movie => movie.won);
      assert.deepEqual(marked.map(movie => movie.movieId).sort(), winners, context);
      const ids = competition.items.map(movie => movie.movieId).filter(Boolean);
      assert.equal(ids.length, new Set(ids).size, context);
      for (const movie of competition.items) {
        assert.ok(movie.title.trim(), context);
        if (movie.posterPath) assert.match(movie.posterPath, /^\/[\w-]+\.(jpg|jpeg|webp|png)$/);
      }
    }
  }
});

test("본경쟁 작품은 같아도 각본상과 황금종려상은 각각 다른 영화에 수상을 표시한다", () => {
  const screenplay = getAwardCompetition("cannes-screenplay", "2023");
  const primary = getAwardCompetition("cannes", "2023");
  assert.ok(screenplay && primary);
  assert.equal(screenplay.items.length, primary.items.length);
  assert.deepEqual(screenplay.items.filter(movie => movie.won).map(movie => movie.title), ["괴물"]);
  assert.deepEqual(primary.items.filter(movie => movie.won).map(movie => movie.title), ["추락의 해부"]);
  const shared = getAwardCompetition("cannes-directing", "2026");
  assert.equal(shared?.items.filter(movie => movie.won).length, 2);
  assert.equal(getAwardCompetition("oscars-directing", "1930"), null);
  assert.notDeepEqual(
    getAwardCompetition("oscars-directing", "1930-2")?.items,
    getAwardCompetition("oscars-directing", "1930-3")?.items,
  );
});

test("영화 ID가 확인되지 않은 과거 수상 기록은 해당 부문에서만 출처와 함께 보여 준다", () => {
  const unlinked = curatedLists.flatMap(list => list.unlinkedWinners ?? []);
  assert.equal(unlinked.length, 17);
  for (const record of unlinked) {
    assert.ok(record.title.trim());
    assert.equal(new URL(record.source).protocol, "https:");
  }
  const award = listsById.get("blue-dragon-directing");
  assert.ok(award);
  const detail = discoveryDetail(
    { ...award, ownerName: "무비모" },
    { ratings: new Map(), savedIds: new Set() },
  );
  assert.equal(detail.unlinkedWinners?.[0].title, "소장수");
  assert.equal(detail.itemCount, 46);
  assert.equal(detail.items.some(item => item.movie.title === "소장수"), false);
});

test("두 번 열린 1930년 시상식은 구분하고 2023년 아카데미와 국내 두 작품상 후보를 복원한다", () => {
  const second = getAwardCompetition("oscars", "1930-2");
  const third = getAwardCompetition("oscars", "1930-3");
  assert.equal(second?.items[0].movieId, "65203");
  assert.equal(third?.items[0].movieId, "143");
  assert.notEqual(second?.source, third?.source);
  assert.equal(getAwardCompetition("oscars", "2023")?.items.length, 10);
  assert.equal(getAwardCompetition("blue-dragon", "2023")?.items.length, 5);
  assert.equal(getAwardCompetition("baeksang", "2023")?.items.length, 5);
  assert.equal(getAwardCompetition("cannes", "2008")?.items.find(movie => movie.movieId === "8881")?.secondPart?.movieId, "8880");
});

test("공개 후보 API는 요청한 회차만 제공하며 없는 회차와 잘못된 목록을 거부한다", async () => {
  const fetchEdition = (id: string, edition: string) => getEditionResponse(
    new Request("https://example.com/api/list-discovery/" + id + "/competitions/" + edition),
    { params: Promise.resolve({ id, edition }) },
  );
  const response = await fetchEdition("oscars", "2023");
  assert.equal(response.status, 200);
  const candidates = getAwardCompetition("oscars", "2023");
  assert.deepEqual(await response.json(), candidates);
  assert.ok(candidates?.items.every(entry => entry.posterPath));
  assert.equal((await fetchEdition("blue-dragon", "1963")).status, 404);
  assert.equal((await fetchEdition("toString", "2023")).status, 404);
  assert.equal((await fetchEdition("oscars", "__proto__")).status, 404);
});

test("수상하지 않은 경쟁작의 관람과 별점은 해당 영화상 진행률과 추천에 포함하지 않는다", () => {
  const cannes = curatedLists.find(list => list.id === "cannes");
  assert.ok(cannes);
  const winner = cannes.items[0];
  const competition = getAwardCompetition(cannes.id, winner.competitionKey!);
  assert.ok(competition);
  const competitors = competition.items.filter(item => item.movieId !== winner.movie.id);
  const source = { ...cannes, ownerName: "무비모" };
  const viewer = {
    ratings: new Map(competitors.map(movie => [movie.movieId!, 5])),
    savedIds: new Set(["cannes"]),
  };
  const detail = discoveryDetail(source, viewer);
  assert.equal(detail.itemCount, 79);
  assert.equal(detail.watchedCount, 0);
  assert.equal(detail.likedCount, 0);
  assert.equal(competition.items.length, 22);
  assert.equal(detail.items[0].competitionKey, "2026");
  assert.ok(!JSON.stringify(detail).includes("posterPath"));
  const overview = discoveryOverview([previewSource(source)], [], viewer);
  assert.equal(overview.saved[0].watchedCount, 0);
  assert.ok(!JSON.stringify(overview).includes(competitors[0].movieId!));
});

test("둘러보기와 상세에서 전체 아카이브를 먼저 받지 않고 로그인 후에도 같은 목록으로 돌아온다", () => {
  const appUrl = new URL("https://example.com/app");
  assert.equal(getWorkspaceArchiveMode(new URL("#lists", appUrl)), "none");
  assert.equal(getWorkspaceArchiveMode(new URL("#lists/oscars", appUrl)), "overview");
  assert.equal(getWorkspaceArchiveMode(new URL("#saved-lists", appUrl)), "full");
  assert.equal(getWorkspaceArchiveMode(new URL("#saved-lists/oscars", appUrl)), "overview");
  assert.equal(getWorkspaceArchiveMode(new URL("?movie=496243#lists/oscars", appUrl)), "full");
  for (const hash of ["#lists", "#lists/oscars", "#saved-lists", "#saved-lists/bong-joon-ho"]) {
    assert.equal(workspaceAuthReturnPath(hash, "vhs"), "/app" + hash);
  }
  assert.equal(readListLocation("#lists/../../bad"), null);
  assert.equal(readListLocation("#lists?bad=true"), null);
});
