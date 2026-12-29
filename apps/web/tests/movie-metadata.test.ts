import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMovieMetadata, buildMovieStructuredData } from "../src/app/movies/[id]/movie-metadata";
import { serializeJsonLd } from "../src/lib/public-metadata";
import { siteUrl } from "../src/lib/site-url";
import type { MovieDetail } from "../src/types/movie";

const movie: MovieDetail = {
  id: "157336",
  title: "인터스텔라",
  originalTitle: "Interstellar",
  description: "우주로 떠난 탐사대의 이야기",
  poster: "https://image.tmdb.org/t/p/w500/poster.jpg",
  year: 2014,
  director: "크리스토퍼 놀란",
  runtime: 169,
  genres: ["SF", "드라마"],
  rating: 4.3,
  source: "tmdb",
};

test("영화 공유 카드에는 작품 포스터를 쓰고 구조화 데이터에는 화면에 나온 정보만 담는다", () => {
  const metadata = buildMovieMetadata(movie);
  const structuredData = buildMovieStructuredData(movie);
  assert.equal(structuredData.url, `${siteUrl}/movies/157336`);
  assert.equal(metadata.alternates.canonical, structuredData.url);
  assert.equal(metadata.openGraph.url, structuredData.url);
  assert.equal(structuredData["@type"], "Movie");
  assert.equal(structuredData.duration, "PT169M");
  assert.equal(structuredData.image, movie.poster);
  assert.equal(structuredData.alternateName, movie.originalTitle);
  assert.deepEqual(structuredData.director, [{ "@type": "Person", name: movie.director }]);
  assert.equal("aggregateRating" in structuredData, false);
  assert.equal(metadata.openGraph.title, "인터스텔라 (2014) | 무비모");
  for (const card of [metadata.openGraph, metadata.twitter]) {
    assert.equal(card.images[0].url, `${siteUrl}/movies/157336/share`);
    assert.equal(card.images[0].alt, "인터스텔라 포스터와 무비모 영화 기록");
  }
});

test("미등록 정보는 생략하고 제목에 들어 있는 태그는 JSON-LD 스크립트 밖에 노출하지 않는다", () => {
  const title = "시사회 </script> 특별편";
  const incompleteMovie: MovieDetail = {
    ...movie,
    title,
    originalTitle: title,
    description: "아직 등록된 줄거리가 없습니다.",
    year: null,
    runtime: null,
    director: null,
    poster: null,
    genres: [],
  };
  const serialized = serializeJsonLd(buildMovieStructuredData(incompleteMovie));
  assert.ok(!serialized.includes("<"));
  assert.deepEqual(JSON.parse(serialized), {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: title,
    url: `${siteUrl}/movies/157336`,
  });
  const metadata = buildMovieMetadata(incompleteMovie);
  assert.ok(metadata.description.includes(title));
  assert.equal(metadata.openGraph.images[0].url, `${siteUrl}/share/films.jpg`);
});

test("영어 공유 카드의 캐시 주소를 구분하고 줄거리는 이모지를 자르지 않고 줄인다", () => {
  const description = "a".repeat(158) + "🎬 followed by more";
  const metadata = buildMovieMetadata({ ...movie, title: "Interstellar", description }, "en");
  assert.equal(metadata.openGraph.title, "Interstellar (2014) | Moviemo");
  assert.equal(metadata.openGraph.images[0].url, `${siteUrl}/movies/157336/share?language=en`);
  assert.equal(metadata.openGraph.locale, "en_US");
  assert.equal(metadata.description, "a".repeat(158) + "🎬…");
  const fallback = buildMovieMetadata({ ...movie, poster: null, description: " A   movie\n story  " }, "en");
  assert.equal(fallback.description, "A movie story");
  assert.equal(fallback.twitter.images[0].url, `${siteUrl}/share/films-en.jpg`);
});
