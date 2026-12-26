import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { movies as sampleMovies } from "../src/data/movies";
import { mergeArchiveMovie, normalizeMovie } from "../src/lib/archive-movies";
import { buildDiscoveryOverview, readDiscoveryOverview } from "../src/server/archive/discovery";
import { createArchiveRepository } from "../src/server/archive/repository";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { ServerTiming } from "../src/server/http/server-timing";
import type { PersonalArchive } from "../src/types/archive";

async function createDiscoveryTestDatabase(t: TestContext) {
  const engine = new PGlite();
  t.after(() => engine.close());
  const queryResultSizes: number[] = [];
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          const result = values
            ? await engine.query<T>(sql, values)
            : (await engine.exec(sql)).at(-1);
          const rows = (result?.rows ?? []) as T[];
          queryResultSizes.push(Buffer.byteLength(JSON.stringify(rows)));
          return { rows };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  const archive = createArchiveRepository(() => pool);
  const readOverview = (userId: string) => readDiscoveryOverview(userId, new ServerTiming(), pool);
  return { archive, engine, readOverview, queryResultSizes };
}

function discoveryFixture(): PersonalArchive {
  const sample = normalizeMovie(sampleMovies[0]);
  const catalog = Array.from({ length: 18 }, (_, index) => ({
    ...sample,
    id: `discovery-${index}`, title: `영화 ${index}`, originalTitle: `Original ${index}`,
    poster: `/images/test-${index}.webp`, rating: 4,
    year: index < 11 ? 1999 : 2012, genres: index % 2 ? ["음악", "음악"] : ["드라마"],
    director: index < 9 ? "감독 가" : "감독 나", runtime: index % 2 ? 90 : 150,
    description: "전체 조회에만 필요한 줄거리",
  }));
  // 저장 순서상 뒤에 있는 샘플 영화는 첫 페이지 맨 앞에 오고, 목록용 메타데이터에 없는 감독은 샘플에서 복원한다.
  const sampleListEntry = { ...sample, title: "저장한 제목", director: null, detailLoaded: false };
  const logs: PersonalArchive["logs"] = catalog.slice(0, 17).map((movie, index) => ({
    id: `log-${index}`, movieId: movie.id, rating: index < 5 ? 5 : 2,
    watchedOn: "2026-01-01", review: "\u00a0\u3000\ufeff", themes: { ost: 4.8, story: 2 },
    spoiler: false, createdAt: "2026-02-01T00:00:00.000Z",
  }));
  logs.push(
    { ...logs[0], id: "sample", movieId: sample.id, watchedOn: "2026-02-15", review: "짧은 감상" },
    { ...logs[8], id: "day-Z", watchedOn: "2026-02-28", rating: 0, createdAt: "2026-02-27T09:00:00.000+09:00" },
    { ...logs[9], id: "day-a", watchedOn: "2026-02-28", rating: null, createdAt: "2026-02-27T00:00:00.000Z" },
    { ...logs[8], id: "unrated", watchedOn: "", rating: null, createdAt: "2026-02-27T00:00:00.000Z" },
    { ...logs[10], id: "march", watchedOn: "2026-03-01", rating: 0, review: "봄", createdAt: "2026-02-28T01:00:00.000Z" },
  );
  return { catalog: [...catalog, sampleListEntry], logs, watchlist: [catalog[17].id] };
}

test("발견 요약은 재관람·동점·샘플 영화의 메타데이터와 서울 월말의 월간 요약을 전체 조회와 동일하게 반환한다", async t => {
  const { archive, readOverview, queryResultSizes } = await createDiscoveryTestDatabase(t);
  const userId = "calendar-owner";
  const fixture = discoveryFixture();
  await archive.write(userId, { revision: 0, archive: fixture });
  const snapshot = await archive.read(userId);
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-02-28T14:59:59Z") });

  const february = await readOverview(userId);
  assert.deepEqual(february, buildDiscoveryOverview(userId, snapshot, "2026-02-28"));
  assert.equal(february.firstWatchedMovies.length, 15);
  assert.equal(february.firstWatchedMovies[0].title, "저장한 제목");
  assert.equal(february.firstWatchedMovies[0].director, sampleMovies[0].director);
  assert.equal(february.reviewCount, 2);
  assert.equal(february.hero.monthlyCount, 3);
  assert.equal(new Map(february.watchedRatings).get(fixture.catalog[8].id), null);
  assert.equal(new Map(february.watchedRatings).get(fixture.catalog[10].id), 0);
  assert.ok(february.hero.insights?.some(card => card.id === "theme"));
  assert.ok((february.hero.insights?.find(card => card.id === "best")?.totalFilmCount ?? 0) > 3);

  queryResultSizes.length = 0;
  assert.deepEqual(await readOverview(userId), february);
  assert.equal(queryResultSizes.length, 1);
  assert.ok(queryResultSizes[0] < 256, "같은 버전은 DB에서 소유자의 버전 정보만 읽어야 한다");

  t.mock.timers.setTime(Date.parse("2026-02-28T15:00:01Z"));
  const march = await readOverview(userId);
  assert.deepEqual(march, buildDiscoveryOverview(userId, snapshot, "2026-03-01"));
  assert.equal(march.hero.monthlyCount, 1);
});

test("같은 버전인 다른 회원의 요약을 구분하고, 첫 저장·감상 수정·찜 해제를 바로 반영한다", async t => {
  const { archive, readOverview } = await createDiscoveryTestDatabase(t);
  const owner = "editor";
  const other = "second-viewer";
  const fixture = discoveryFixture();
  const movie = fixture.catalog[0];
  const log = fixture.logs[0];
  assert.deepEqual((await readOverview(owner)).watchedRatings, []);
  const saved = await archive.write(owner, {
    revision: 0, archive: { catalog: [movie], logs: [log], watchlist: [movie.id] },
  });
  await archive.write(other, {
    revision: 0, archive: { catalog: [movie], logs: [{ ...log, rating: 1 }], watchlist: [] },
  });
  assert.deepEqual((await readOverview(owner)).watchedRatings, [[movie.id, 5]]);
  assert.deepEqual((await readOverview(other)).watchedRatings, [[movie.id, 1]]);
  assert.deepEqual((await readOverview(owner)).watchlistIds, [movie.id]);
  const unsaved = await archive.writeWatchlist(owner, {
    movieId: movie.id, saved: false, revision: saved.revision,
  });
  assert.deepEqual((await readOverview(owner)).watchlistIds, []);
  await archive.writeLog(owner, { movie, log: { ...log, rating: null, review: "수정" }, revision: unsaved.revision });
  const updated = await readOverview(owner);
  assert.deepEqual(updated, buildDiscoveryOverview(owner, await archive.read(owner)));
  assert.deepEqual(updated.watchedRatings, [[movie.id, null]]);
  assert.equal(updated.reviewCount, 1);
  assert.deepEqual((await readOverview(other)).watchedRatings, [[movie.id, 1]]);
});

test("본 영화 요약에서 찜하면 줄거리를 유지하고 이전 클라이언트의 빈 줄거리도 복구한다", async t => {
  const { archive, readOverview } = await createDiscoveryTestDatabase(t);
  const userId = "watched-bookmark";
  const fixture = discoveryFixture();
  const movie = fixture.catalog[0];
  const log = fixture.logs[0];
  await archive.writeLog(userId, { movie, log, revision: 0 });
  const overview = await readOverview(userId);
  const summary = overview.firstWatchedMovies[0];
  assert.equal(summary.description, "");
  assert.equal(summary.detailLoaded, false);
  const stored = await archive.read(userId);
  const merged = mergeArchiveMovie(stored.archive.catalog[0], summary);
  assert.deepEqual(merged, movie);

  const saved = await archive.writeWatchlist(userId, {
    saved: true, revision: overview.revision, movie: { ...summary, detailLoaded: true },
  });
  assert.deepEqual(saved.movie, movie);
  const reloaded = await archive.read(userId);
  assert.deepEqual(reloaded.archive.watchlist, [movie.id]);
  assert.deepEqual(reloaded.archive.catalog, [movie]);
  assert.equal(reloaded.archive.logs[0].review, log.review);

  await archive.writeWatchlist(userId, { saved: false, revision: saved.revision, movieId: movie.id });
  assert.deepEqual((await archive.read(userId)).archive.catalog, [movie]);
});

test("캐시한 아카이브가 삭제되거나 같은 버전으로 새로 생성되면 이전 요약을 재사용하지 않는다", async t => {
  const { archive, engine, readOverview } = await createDiscoveryTestDatabase(t);
  const userId = "restored-owner";
  const fixture = discoveryFixture();
  const catalog = [fixture.catalog[0]];
  const log = fixture.logs[0];
  await archive.write(userId, { revision: 0, archive: { catalog, logs: [log], watchlist: [] } });
  // 복원 시각을 구분할 수 있도록 기존 소유자 행의 수정 시각을 명시적으로 고정한다.
  await engine.query("UPDATE moviemo.archive_owners SET updated_at = '2020-01-01' WHERE user_id = $1", [userId]);
  const first = await readOverview(userId);
  assert.deepEqual(first.watchedRatings, [[log.movieId, 5]]);

  const deleteOwner = () => engine.query("DELETE FROM moviemo.archive_owners WHERE user_id = $1", [userId]);
  await deleteOwner();
  await archive.write(userId, {
    revision: 0, archive: { catalog, logs: [{ ...log, rating: 2 }], watchlist: [] },
  });
  const restored = await readOverview(userId);
  assert.equal(restored.revision, first.revision);
  assert.deepEqual(restored.watchedRatings, [[log.movieId, 2]]);

  await deleteOwner();
  const removed = await readOverview(userId);
  assert.equal(removed.revision, 0);
  assert.deepEqual(removed.watchedRatings, []);
  assert.deepEqual(removed.firstWatchedMovies, []);
});
