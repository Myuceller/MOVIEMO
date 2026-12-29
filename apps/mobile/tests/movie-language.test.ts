import assert from "node:assert/strict";
import { test } from "node:test";
import { getClientLocale, setClientLocale } from "@moviemo/i18n/store";
import { loadCrewWorks, loadMovieDetail, loadMovies } from "../src/movie-data";

test("언어를 바꾸면 진행 중인 영화 요청과 저장한 목록·상세·추천을 언어별로 구분한다", async context => {
  const previousLocale = getClientLocale();
  context.after(() => setClientLocale(previousLocale));
  const urls: URL[] = [];
  context.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    urls.push(url);
    const title = url.searchParams.get("language") === "en" ? "Test movie" : "테스트 영화";
    if (url.pathname.endsWith("/crew-works")) {
      return Response.json({ data: [{ movies: [{ title }] }] });
    }
    if (url.pathname.endsWith("/movies")) {
      return Response.json({ data: [{ title }] });
    }
    return Response.json({ data: { title } });
  });

  async function loadTitles() {
    const baseUrl = "https://language.test";
    const signal = new AbortController().signal;
    const [list, detail, recommendations] = await Promise.all([
      loadMovies({ baseUrl, query: "", page: 1, signal }),
      loadMovieDetail({ baseUrl, id: "17", signal }),
      loadCrewWorks(baseUrl, { movieId: "17", roles: ["director"] }, signal),
    ]);
    return [list.data[0].title, detail.title, recommendations[0].movies[0].title];
  }

  setClientLocale("ko");
  const koreanTitles = loadTitles();
  setClientLocale("en");
  const englishTitles = loadTitles();
  assert.deepEqual(await koreanTitles, Array(3).fill("테스트 영화"));
  assert.deepEqual(await englishTitles, Array(3).fill("Test movie"));
  assert.deepEqual(await loadTitles(), await englishTitles);
  setClientLocale("ko");
  assert.deepEqual(await loadTitles(), await koreanTitles);
  assert.equal(urls.length, 6);
  assert.equal(urls.filter(url => url.searchParams.has("language")).length, 3);
});
