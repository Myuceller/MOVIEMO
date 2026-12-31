import assert from "node:assert/strict";
import { test } from "node:test";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { catalogMetadata, catalogPath } from "../src/app/films/catalog-metadata";
import { brandMetadata, publicPageMetadata, sharedListMetadata } from "../src/lib/public-metadata";
import { curatedLists } from "../src/server/film-lists/curated";
import { findPublicList, getPublicListDetail, publicListMetadata } from "../src/server/film-lists/public-lists";
import { parseMovieId } from "../src/server/movies/validation";
import { getShareOrigin, productionSiteUrl, siteUrl } from "../src/lib/site-url";

test("기존 운영 주소에서 복사한 링크만 대표 주소로 보내고 미리보기와 로컬 주소는 유지한다", () => {
  assert.equal(getShareOrigin("https://scenelog-nine.vercel.app"), productionSiteUrl);
  assert.equal(getShareOrigin("https://moviemo-app.vercel.app"), productionSiteUrl);
  for (const origin of [productionSiteUrl, "http://localhost:3000", "https://moviemo-preview.vercel.app"]) {
    assert.equal(getShareOrigin(origin), origin);
  }
});

test("홈은 대표 주소와 브랜드 이미지를 사용하고 하위 페이지는 자기 주소를 공유한다", () => {
  assert.equal(productionSiteUrl, "https://moviemo.app");
  for (const path of ["/", "/app"] as const) {
    const { openGraph, twitter } = brandMetadata("ko", path);
    assert.equal(openGraph.title, "무비모 — 같은 영화, 다른 감상.");
    assert.equal(openGraph.url, siteUrl + path);
    assert.equal(openGraph.images[0].url, `${siteUrl}/share/community.jpg`);
    assert.equal(twitter.images[0].url, openGraph.images[0].url);
  }
  const profile = publicPageMetadata({ locale: "en", title: "Mira", description: "Movies", path: "/people/mira" });
  assert.equal(profile.openGraph.url, `${siteUrl}/people/mira`);
  assert.equal(profile.openGraph.images[0].url, `${siteUrl}/share/community-en.jpg`);
  assert.equal(profile.twitter.title, "Mira | Moviemo");
});

test("첫 페이지로 돌아갈 때 page=1을 생략하고 검색어는 화면 이동에만 사용한다", () => {
  assert.equal(catalogPath(1), "/films");
  assert.equal(catalogPath(1, "A & B"), "/films?query=A+%26+B");
  assert.equal(catalogPath(2, "A & B"), "/films?query=A+%26+B&page=2");
  const secondPage = catalogMetadata("ko", { page: 2, query: "" });
  assert.ok("alternates" in secondPage);
  assert.equal(secondPage.openGraph.url, `${siteUrl}/films?page=2`);
  assert.equal(secondPage.alternates.canonical, secondPage.openGraph.url);
  assert.match(secondPage.twitter.title, /2페이지/);
  for (const locale of ["en", "ko"] as const) {
    const search = catalogMetadata(locale, { page: 2, query: "sensitive-search" });
    assert.ok("robots" in search);
    assert.deepEqual(search.robots, { index: false, follow: true });
    assert.equal(search.openGraph.url, undefined);
    assert.ok(!("alternates" in search));
    assert.ok(!JSON.stringify(search).includes("sensitive-search"));
    assert.equal(search.twitter.images[0].url, locale === "en" ? siteUrl + "/share/films-en.jpg" : siteUrl + "/share/films.jpg");
  }
});

test("목록은 항상 색인에서 제외하고 비회원에게 공개된 제목과 주소만 공유한다", () => {
  const id = "432f321d-a004-4900-9129-0ac82ce03008";
  for (const kind of ["lists", "tier-lists"] as const) {
    const published = sharedListMetadata({ kind, id, publicTitle: "내가 고른 영화", locale: "en" });
    assert.deepEqual(published.robots, { index: false, follow: false });
    assert.equal(published.openGraph.url, `${siteUrl}/${kind}/${id}`);
    assert.equal(published.twitter.title, "내가 고른 영화 | Moviemo");
    assert.equal(published.twitter.images[0].url, `${siteUrl}/share/${kind}-en.jpg`);
    const hidden = sharedListMetadata({ kind, id, publicTitle: null, locale: "ko" });
    assert.deepEqual(hidden.robots, published.robots);
    assert.ok(!JSON.stringify(hidden).includes(id));
    assert.equal(hidden.openGraph.title, kind === "lists" ? "영화 리스트 | 무비모" : "영화 티어리스트 | 무비모");
    assert.equal(hidden.twitter.title, hidden.openGraph.title);
  }
});

test("감독과 시상 부문은 각자 대표 주소와 제목을 갖고 회원 정보 없이 열린다", () => {
  for (const list of curatedLists) {
    const directory = list.kind === "director" ? "directors" : "awards";
    const canonical = `${siteUrl}/${directory}/${list.id}`;
    assert.equal(findPublicList(list.kind, list.id), list);
    assert.equal(findPublicList(list.kind === "director" ? "award" : "director", list.id), undefined);
    const metadata = publicListMetadata(list, "ko");
    assert.equal(metadata.alternates.canonical, canonical);
    assert.equal(metadata.openGraph.url, canonical);
    assert.ok(metadata.description.includes(list.items[0].movie.title));
    const detail = getPublicListDetail(list);
    assert.equal(detail.saved, false);
    assert.equal(detail.items.length, list.items.length);
    assert.ok(detail.items.every(item => !item.watched && item.rating === null));
  }
  const adapted = findPublicList("award", "oscars-adapted");
  assert.ok(adapted);
  assert.equal(publicListMetadata(adapted, "ko").title, "아카데미 각색상");
  assert.equal(findPublicList("director", "not-a-director"), undefined);
});

test("사이트맵에는 공개 고정 목록과 중복 없는 영화 상세 주소를 포함한다", () => {
  assert.equal(robots().sitemap, `${siteUrl}/sitemap.xml`);
  const urls = sitemap().map(entry => entry.url);
  assert.ok(!urls.includes(siteUrl + "/community"));
  const movieUrls = curatedLists.flatMap(list =>
    list.items.map(({ movie }) => `${siteUrl}/movies/${parseMovieId(movie.id)}`),
  );
  assert.equal(new Set(urls).size, urls.length);
  const listUrls = curatedLists.map(list =>
    siteUrl + (list.kind === "director" ? "/directors/" : "/awards/") + list.id,
  );
  assert.deepEqual(new Set(urls), new Set([siteUrl + "/", siteUrl + "/films", ...listUrls, ...movieUrls]));
  for (const path of ["/", "/films", "/movies/496243"]) {
    assert.ok(urls.includes(siteUrl + path));
  }
  for (const url of urls) {
    const { origin, pathname, search, hash } = new URL(url);
    assert.equal(origin, siteUrl);
    assert.equal(search, "");
    assert.equal(hash, "");
    assert.match(pathname, /^\/(films|movies\/[1-9]\d*|(?:directors|awards)\/[a-z0-9-]+)?$/);
  }
});

test("영화 상세에서 받을 수 없는 ID는 사이트맵에 추가하지 않는다", context => {
  const originalSitemap = sitemap();
  const list = curatedLists[0];
  const originalItems = list.items;
  const example = originalItems[0];
  const invalidItems = ["0", "0123", "../app", "2147483648"].map(id => ({
    ...example,
    movie: { ...example.movie, id },
  }));
  context.after(() => {
    list.items = originalItems;
  });
  list.items = [...originalItems, ...invalidItems];

  assert.deepEqual(sitemap(), originalSitemap);
});
