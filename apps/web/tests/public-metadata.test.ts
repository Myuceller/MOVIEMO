import assert from "node:assert/strict";
import { test } from "node:test";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import { homeDescription, homeTitle, publicPageMetadata } from "../src/lib/public-metadata";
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
  const home = publicPageMetadata({ title: homeTitle, description: homeDescription, path: "/" });
  assert.equal(home.openGraph.title, homeTitle);
  assert.equal(home.openGraph.url, `${siteUrl}/`);
  assert.equal(home.openGraph.url, home.alternates.canonical);
  assert.equal(home.openGraph.images[0].url, `${siteUrl}/images/moviemo-share.png`);
  assert.deepEqual(home.twitter.images, home.openGraph.images);

  const secondPage = publicPageMetadata({
    title: "영화 둘러보기 · 2페이지",
    description: "영화 둘러보기",
    path: "/films?page=2",
  });
  assert.equal(secondPage.openGraph.url, `${siteUrl}/films?page=2`);
  assert.equal(secondPage.alternates.canonical, secondPage.openGraph.url);
  assert.equal(secondPage.twitter.title, "영화 둘러보기 · 2페이지 | 무비모");
});

test("사이트맵은 대표 도메인의 공개 화면과 중복 없는 영화 상세 주소만 안내한다", () => {
  assert.equal(robots().sitemap, `${siteUrl}/sitemap.xml`);
  const urls = sitemap().map(entry => entry.url);
  assert.equal(new Set(urls).size, urls.length);
  for (const path of ["/", "/films", "/community", "/movies/496243"]) {
    assert.ok(urls.includes(siteUrl + path));
  }
  for (const url of urls) {
    const { origin, pathname, search, hash } = new URL(url);
    assert.equal(origin, siteUrl);
    assert.equal(search, "");
    assert.equal(hash, "");
    assert.match(pathname, /^\/(films|community|movies\/[1-9]\d*)?$/);
  }
});
