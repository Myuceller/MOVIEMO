import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { normalizeMovie } from "../src/lib/archive-movies";
import { loadPosters } from "../src/lib/canvas-image";
import { loadCanvasPoster } from "../src/lib/canvas-poster";
import { loadJournalPosters } from "../src/lib/journal-render";

const poster = "https://image.tmdb.org/t/p/w500/movie.jpg";
const movie = normalizeMovie({
  id: "57270", title: "구타유발자들", year: 2006, poster, originalTitle: "",
  genres: [], rating: null, description: "", source: "tmdb",
});

function replaceGlobal(context: TestContext, name: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  });
}

function mockImages(context: TestContext, response: (url: string) => "load" | "error" | "pending") {
  const requests: string[] = [];
  class MockImage {
    crossOrigin = "";
    onload?: () => void;
    onerror?: () => void;
    set src(url: string) {
      assert.equal(this.crossOrigin, "anonymous");
      requests.push(url);
      const status = response(url);
      if (status === "load") this.onload?.();
      if (status === "error") this.onerror?.();
    }
    removeAttribute(name: string) {
      assert.equal(name, "src");
    }
  }
  replaceGlobal(context, "Image", MockImage);
  return requests;
}

test("캔버스는 일반 TMDB 캐시와 분리하고 로컬 파일과 외부 주소 검증을 유지한다", async context => {
  const requests = mockImages(context, () => "load");
  assert.ok(await loadCanvasPoster(poster));
  assert.ok(await loadCanvasPoster("/images/interstellar.jpg"));
  assert.equal(await loadCanvasPoster(poster + "?other=1"), null);
  assert.equal(await loadCanvasPoster("https://other.example/movie.jpg"), null);
  assert.deepEqual(requests, [poster + "?canvas=1", "/images/interstellar.jpg"]);
});

test("티어표는 응답이 멈춘 포스터만 작은 크기로 한 번 재시도한다", async context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const requests = mockImages(context, url => url.includes("/w342/") ? "pending" : "load");
  const loading = loadCanvasPoster(poster, 342);
  context.mock.timers.tick(10_000);
  assert.ok(await loading);
  assert.deepEqual(requests, [
    "https://image.tmdb.org/t/p/w342/movie.jpg?canvas=1",
    "https://image.tmdb.org/t/p/w185/movie.jpg?canvas=1",
  ]);
});

test("두 크기가 모두 실패해도 달력과 티어표는 해당 제목과 다른 포스터를 유지한다", async context => {
  const localMovie = { ...movie, id: "157336", title: "인터스텔라", poster: "/images/interstellar.jpg" };
  const requests = mockImages(context, url => url === localMovie.poster ? "load" : "error");
  const fontTexts: string[] = [];
  replaceGlobal(context, "document", { fonts: { load: (_font: string, text: string) => fontTexts.push(text) } });
  const posters = await loadPosters([movie, localMovie, movie], 500);
  assert.deepEqual(posters.get(movie.id), { image: null, title: movie.title });
  assert.ok(posters.get(localMovie.id)?.image);
  assert.deepEqual(fontTexts, [movie.title + "…"]);
  assert.deepEqual(requests.sort(), [
    localMovie.poster,
    "https://image.tmdb.org/t/p/w342/movie.jpg?canvas=1",
    poster + "?canvas=1",
  ]);
});

test("다이어리 우표는 실패한 포스터를 다음에 다시 받고 성공한 이미지는 재사용한다", async context => {
  let isOffline = true;
  const requests = mockImages(context, () => isOffline ? "error" : "load");
  const loadStamps = () => loadJournalPosters([movie], [movie.id, movie.id]);
  assert.equal((await loadStamps()).size, 0);
  isOffline = false;
  const recovered = await loadStamps();
  assert.ok(recovered.get(movie.id));
  assert.equal((await loadStamps()).get(movie.id), recovered.get(movie.id));
  assert.equal(requests.length, 3);
});
