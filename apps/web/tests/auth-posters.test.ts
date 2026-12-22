import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { confirmationPosters, loginPosters } from "../src/components/auth/auth-posters";

test("로그인 포스터는 국내 전체·12·15세 관람가로 확인한 서로 다른 영화 20편을 사용한다", () => {
  const allowedRatings = new Set(["ALL", "12", "15"]);
  assert.equal(loginPosters.length, 20);
  assert.equal(new Set(loginPosters.map(poster => poster.movieId)).size, loginPosters.length);
  assert.ok(loginPosters.every(poster => allowedRatings.has(poster.koreanRating)));
  assert.ok(loginPosters.every(poster => poster.movieId !== 120467), "19세 등급 이력이 있는 영화 제외");
});

test("인증번호 화면도 검토한 포스터만 사용하고 이미지 오류 시 로컬 대체 파일을 제공한다", () => {
  assert.equal(confirmationPosters.length, 5);
  assert.ok(confirmationPosters.every(poster => loginPosters.includes(poster)));
  for (const poster of loginPosters) {
    assert.match(poster.fallbackSrc, /^\/images\/[a-z-]+\.jpg$/);
    assert.ok(existsSync(new URL(`../public${poster.fallbackSrc}`, import.meta.url)), poster.fallbackSrc);
    assert.ok(
      poster.src.startsWith("/images/") || /^https:\/\/image\.tmdb\.org\/t\/p\/w500\/[a-zA-Z0-9]+\.jpg$/.test(poster.src),
      poster.src,
    );
  }
});
