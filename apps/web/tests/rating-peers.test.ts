import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../src/app/api/archive/rating-peers/route";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { ratingPeers } from "../src/lib/collection-insights";
import { createRatingPeersHandler } from "../src/server/archive/rating-peers";
import { createArchiveRepository } from "../src/server/archive/repository";
import { createCleanupDatabase } from "./cleanup-database";

const url = "http://localhost/api/archive/rating-peers";
const viewer = async () => ({ id: "viewer" });

test("동점 영화는 인증과 영화 ID, 0~50의 정수 별점이 필요하다", async () => {
  assert.equal((await GET(new Request(url + "?movieId=current&ratingTenths=45"))).status, 401);
  const read = createRatingPeersHandler(viewer, () => assert.fail("유효하지 않은 요청은 DB에 접근하지 않는다"));
  for (const query of ["ratingTenths=40", "movieId=current", "movieId=%00&ratingTenths=45"]) {
    assert.equal((await read(new Request(url + "?" + query))).status, 400);
  }
  for (const rating of ["", "-1", "51", "4.5", "1e1"]) {
    const response = await read(new Request(url + "?movieId=current&ratingTenths=" + rating));
    assert.equal(response.status, 400);
  }
});

test("동점 영화 조회는 본인의 최신 회차만 기존 비교 순서와 같은 순서로 반환한다", async t => {
  const { pool } = await createCleanupDatabase(t);
  const repository = createArchiveRepository(() => pool);
  const catalog = ["current", "a", "b", "c", "d", "e"].map(id => ({
    ...normalizeMovie(movies[0]), id, title: "제목 " + id,
  }));
  function record(id: string, movieId: string, rating: number | null, day: string) {
    return {
      id, movieId, rating, watchedOn: "", createdAt: `2026-01-${day}T00:00:00.000Z`,
      review: "감상 " + id, spoiler: false, themes: {},
    };
  }
  const logs = [
    record("self", "current", 4.5, "01"),
    record("b-old", "b", 2, "01"),
    record("a", "a", 4.5, "02"),
    { ...record("b", "b", 4.5, "02"), watchedOn: "2026-01-02", spoiler: true },
    record("c-old", "c", 4.5, "03"),
    record("c", "c", null, "03"),
    record("d", "d", 0, "04"),
    record("e", "e", 4.5, "05"),
  ];
  await repository.write("viewer", { revision: 0, archive: { catalog, logs, watchlist: [] } });
  await repository.write("other", { revision: 0, archive: {
    catalog: [{ ...catalog[1], title: "다른 회원의 제목" }],
    logs: [{ ...logs[2], review: "다른 회원의 감상" }],
    watchlist: [],
  } });
  const read = createRatingPeersHandler(viewer, () => pool);
  const userLogs = logs.map(log => ({ ...log, userId: "viewer" }));
  for (const rating of [4.5, 0, 2, 5]) {
    const params = new URLSearchParams({ ratingTenths: String(rating * 10), movieId: "current", userId: "other" });
    const response = await read(new Request(url + "?" + params));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("vary"), "Authorization");
    const peers = ratingPeers(catalog, userLogs, "viewer", "current", rating).map(({ movie, log }) => ({
      movie: { id: movie.id, title: movie.title, poster: movie.poster },
      log: { id: log.id, watchedOn: log.watchedOn, review: log.review, spoiler: log.spoiler },
    }));
    assert.deepEqual(await response.json(), { peers });
  }
});
