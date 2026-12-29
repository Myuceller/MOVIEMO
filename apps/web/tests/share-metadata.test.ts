import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import sharp from "sharp";
import { GET as getMovieCard } from "@/app/movies/[id]/share/route";
import { shareMetadata } from "@/lib/public-metadata";
import { siteUrl } from "@/lib/site-url";

test("한영 공유 이미지 8장은 메타데이터와 동일한 1200×630 JPEG다", async () => {
  for (const locale of ["ko", "en"] as const) {
    for (const card of ["community", "films", "lists", "tier-lists"] as const) {
      const { openGraph, twitter } = shareMetadata({ locale, card, title: "Test", description: "Test" });
      const path = `/share/${card}${locale === "en" ? "-en" : ""}.jpg`;
      const { width, height, format } = await sharp("public" + path).metadata();
      assert.deepEqual([width, height, format], [1200, 630, "jpeg"]);
      const image = openGraph.images[0];
      assert.equal(image.url, siteUrl + path);
      assert.equal(image.type, "image/jpeg");
      assert.deepEqual([image.width, image.height], [width, height]);
      assert.equal(/[가-힣]/.test(image.alt), locale === "ko");
      assert.deepEqual(twitter.images, [{ url: image.url, alt: image.alt }]);
      assert.equal(twitter.card, "summary_large_image");
    }
  }
});

const movie = {
  id: "157336",
  title: "인터스텔라",
  originalTitle: "Interstellar",
  poster: "https://image.tmdb.org/t/p/w500/poster.jpg",
  runtime: 169,
};

test("잘못된 영화 주소에는 외부 요청 없이 404를 돌려준다", async context => {
  context.mock.method(globalThis, "fetch", () => assert.fail("잘못된 영화 ID"));
  const response = await getMovieCard(new Request("http://localhost/"), { params: Promise.resolve({ id: "bad" }) });
  assert.equal(response.status, 404);
  const unsupported = new Request("http://localhost/movies/157336/share?language=en&language=ko");
  assert.equal((await getMovieCard(unsupported, { params: Promise.resolve({ id: movie.id }) })).status, 404);
});

test("포스터가 정상일 때만 영화별 카드를 캐시하고 오류가 나면 기본 이미지를 보낸다", async context => {
  const originalToken = process.env.TMDB_READ_ACCESS_TOKEN;
  process.env.TMDB_READ_ACCESS_TOKEN = "test";
  context.after(() => {
    if (originalToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
    else process.env.TMDB_READ_ACCESS_TOKEN = originalToken;
  });
  const calls: string[] = [];
  const signals: (AbortSignal | null | undefined)[] = [];
  let posterAvailable = true;
  context.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    calls.push(input.toString());
    signals.push(init?.signal);
    if (input.toString() === movie.poster) {
      assert.equal(init?.redirect, "error");
      assert.equal(new Headers(init?.headers).has("authorization"), false);
      if (!posterAvailable) return new Response(null, { status: 503 });
      return new Response(new Uint8Array(await readFile("public/images/interstellar.jpg")));
    }
    return Response.json({
      id: Number(movie.id), title: movie.title, original_title: movie.originalTitle, poster_path: "/poster.jpg",
      vote_average: 8.6, vote_count: 10, genres: [], runtime: movie.runtime, credits: { crew: [] },
    });
  });
  const request = new Request("http://localhost/movies/157336/share?poster=https://ignored.example.org");
  const params = Promise.resolve({ id: movie.id });
  const template = await readFile("public/share/films.jpg");
  const response = await getMovieCard(request, { params });
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0]).searchParams.get("language"), "ko-KR");
  assert.equal(calls[1], movie.poster);
  assert.ok(signals[0] instanceof AbortSignal);
  assert.equal(signals[0], signals[1]);
  assert.equal(response.headers.get("Content-Type"), "image/jpeg");
  assert.match(response.headers.get("Cache-Control") ?? "", /s-maxage=3600/);
  const rendered = Buffer.from(await response.arrayBuffer());
  const { width, height } = await sharp(rendered).metadata();
  assert.deepEqual([width, height], [1200, 630]);
  assert.ok(!rendered.equals(template));

  posterAvailable = false;
  const fallback = await getMovieCard(request, { params });
  assert.equal(fallback.headers.get("Cache-Control"), "public, max-age=60");
  assert.ok(Buffer.from(await fallback.arrayBuffer()).equals(template));

  const english = await getMovieCard(new Request("http://localhost/movies/157336/share?language=en"), { params });
  assert.equal(new URL(calls.at(-2)!).searchParams.get("language"), "en-US");
  assert.ok(Buffer.from(await english.arrayBuffer()).equals(await readFile("public/share/films-en.jpg")));
});
