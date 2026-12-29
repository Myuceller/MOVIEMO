import assert from "node:assert/strict";
import { afterEach, beforeEach, test, mock } from "node:test";
import { GET as listMovies } from "../src/app/api/movies/route";
import { GET as crewWorks } from "../src/app/api/movies/[id]/crew-works/route";
import type { CrewWorks } from "@moviemo/types";

const originalToken = process.env.TMDB_READ_ACCESS_TOKEN;
beforeEach(() => { process.env.TMDB_READ_ACCESS_TOKEN = "test-token-never-public"; });
afterEach(() => {
  mock.restoreAll();
  if (originalToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
  else process.env.TMDB_READ_ACCESS_TOKEN = originalToken;
});

const work = (id: number, job: string, extra: Record<string, unknown> = {}) => ({
  id, job, title: `영화 ${id}`, original_title: `Film ${id}`, release_date: "2010-01-01", poster_path: "/poster.jpg",
  vote_average: 8, vote_count: 100, genre_ids: [18], ...extra,
});
const credits = {
  crew: [
    { id: 1, name: "각색 작가", job: "Screenplay" },
    { id: 2, name: "감독 겸 작가", job: "Writer" },
    { id: 2, name: "감독 겸 작가", job: "Director" },
  ],
};
const filmography = {
  crew: [
    work(157336, "Director"),
    work(10, "Director"),
    work(10, "Writer"),
    work(11, "Producer"),
    work(12, "Director", { vote_count: 3 }),
    work(13, "Director", { release_date: "2999-01-01" }),
    work(14, "Director", { genre_ids: [99] }),
    work(15, "Screenplay", { vote_count: 500 }),
  ],
};

function mockTmdb() {
  const urls: URL[] = [];
  mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    urls.push(url);
    if (url.pathname.endsWith("/genre/movie/list")) return Response.json({ genres: [{ id: 18, name: "드라마" }] });
    if (url.pathname.endsWith("/credits")) return Response.json(credits);
    if (url.pathname.endsWith("/movie_credits")) return Response.json(filmography);
    return Response.json({ page: 1, total_pages: 1, total_results: 0, results: [] });
  });
  return urls;
}
const requestWorks = (query: string) =>
  crewWorks(new Request(`http://localhost/api/movies/157336/crew-works${query}`), { params: Promise.resolve({ id: "157336" }) });

test("returns released, rated works of the same person in the same role", async () => {
  const urls = mockTmdb();
  const response = await requestWorks("?roles=director,writer,composer");
  assert.equal(response.status, 200);
  const { data }: { data: CrewWorks[] } = await response.json();
  assert.deepEqual(data.map(entry => [entry.role, entry.person.id, entry.movies.map(movie => movie.id)]), [
    ["director", 2, ["10"]],
    ["writer", 2, ["15", "10"]],
  ]);
  assert.deepEqual(data[0].movies[0].genres, ["드라마"]);
  assert.ok(urls.some(url => url.pathname.endsWith("/person/2/movie_credits")));
});

test("rejects unknown roles", async () => {
  mockTmdb();
  assert.equal((await requestWorks("")).status, 400);
  assert.equal((await requestWorks("?roles=producer")).status, 400);
});

test("제작진의 다른 작품과 장르 요청에도 같은 언어를 보낸다", async () => {
  const urls = mockTmdb();
  const response = await requestWorks("?roles=director&language=en");
  assert.equal(response.status, 200);
  assert.equal(urls.length, 3);
  assert.ok(urls.every(url => url.searchParams.get("language") === "en-US"));
  assert.equal((await requestWorks("?roles=director&language=en&language=ko")).status, 400);
  assert.equal(urls.length, 3);
});

test("acclaimed lists are sorted by rating among widely rated films", async () => {
  const urls = mockTmdb();
  const response = await listMovies(new Request("http://localhost/api/movies?genreId=27&sort=acclaimed"));
  assert.equal(response.status, 200);
  const discover = urls.find(url => url.pathname.endsWith("/discover/movie"))!;
  assert.equal(discover.searchParams.get("sort_by"), "vote_average.desc");
  assert.equal(discover.searchParams.get("vote_count.gte"), "500");
  assert.equal(discover.searchParams.get("with_genres"), "27");
  assert.equal((await listMovies(new Request("http://localhost/api/movies?sort=new"))).status, 400);
});
