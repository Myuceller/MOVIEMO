import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import {
  confirmationPosters,
  loginPosters,
  postersPerColumn,
  selectLoginPosters,
} from "../src/components/auth/auth-posters";
import { isExcludedLoginPosterPath } from "../src/lib/login-poster-moderation";

test("로그인 포스터는 국내 전체·12·15세 관람가로 확인한 서로 다른 영화 20편을 사용한다", () => {
  const allowedRatings = new Set(["ALL", "12", "15"]);
  assert.equal(loginPosters.length, 20);
  assert.equal(new Set(loginPosters.map(poster => poster.movieId)).size, loginPosters.length);
  assert.ok(loginPosters.every(poster => allowedRatings.has(poster.koreanRating)));
  assert.ok(loginPosters.every(poster => poster.movieId !== 120467), "19세 등급 이력이 있는 영화 제외");
  assert.ok(loginPosters.every(poster => !isExcludedLoginPosterPath(poster.src)));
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

function liveCandidate(movieId: number) {
  return {
    movieId,
    title: `영화 ${movieId}`,
    koreanRating: "12",
    src: `https://image.tmdb.org/t/p/w500/movie${movieId}.jpg`,
  };
}

test("첫 줄의 로컬 포스터는 API가 같은 영화의 다른 이미지를 주거나 실패해도 유지한다", () => {
  const fixedIndexes = [0, 2 * postersPerColumn];
  const duplicateMovies = fixedIndexes.map(index => liveCandidate(loginPosters[index].movieId));
  const candidates = Array.from({ length: 16 }, (_, index) => liveCandidate(800000 + index));
  const liveWall = selectLoginPosters({ posters: [...duplicateMovies, ...candidates] }, () => 0.99);
  const fallbackWall = selectLoginPosters(undefined, () => 0);

  for (const index of fixedIndexes) {
    assert.match(loginPosters[index].src, /^\/images\//);
    assert.equal(liveWall[index], loginPosters[index]);
    assert.equal(fallbackWall[index], loginPosters[index]);
  }
  assert.equal(new Set(liveWall.map(poster => poster.movieId)).size, loginPosters.length);
  assert.ok(candidates.every(candidate => liveWall.some(poster => poster.src === candidate.src)));
});

test("최근 포스터가 충분하면 검토한 영화와 섞되 새로고침마다 영화와 배치가 달라진다", () => {
  const candidates = Array.from({ length: 24 }, (_, index) => liveCandidate(800000 + index));
  const originalReviewedMovieIds = loginPosters.map(poster => poster.movieId);
  const response = { posters: candidates };
  const firstWall = selectLoginPosters(response, () => 0);
  const secondWall = selectLoginPosters(response, () => 0.99);

  for (const wall of [firstWall, secondWall]) {
    assert.equal(wall.length, 20);
    assert.equal(new Set(wall.map(poster => poster.movieId)).size, wall.length);
    assert.equal(new Set(wall.map(poster => poster.src)).size, wall.length);
    assert.equal(wall.filter(poster => originalReviewedMovieIds.includes(poster.movieId)).length, 4);
  }
  assert.notDeepEqual(firstWall.map(poster => poster.movieId), secondWall.map(poster => poster.movieId));
  assert.notDeepEqual(
    firstWall.map(poster => poster.movieId).sort(),
    secondWall.map(poster => poster.movieId).sort(),
  );
  assert.deepEqual(loginPosters.map(poster => poster.movieId), originalReviewedMovieIds);
});

test("15세 관람가를 허용하고 검증되지 않은 영화·등급·이미지 주소와 중복 포스터를 제외한다", () => {
  const safeCandidate = liveCandidate(800001);
  const duplicateImage = { ...liveCandidate(800002), src: safeCandidate.src };
  const reviewedPoster = loginPosters.find(poster => poster.src.startsWith("https://"));
  assert.ok(reviewedPoster);
  const response = {
    posters: [
      safeCandidate,
      safeCandidate,
      duplicateImage,
      { ...liveCandidate(800003), koreanRating: "19" },
      { ...liveCandidate(800004), koreanRating: "" },
      { ...liveCandidate(800005), koreanRating: "15" },
      { ...liveCandidate(120467), koreanRating: "12" },
      { ...liveCandidate(800006), src: "https://example.com/poster.jpg" },
      { ...liveCandidate(800007), src: `${safeCandidate.src}?unexpected=value` },
      { ...liveCandidate(800008), movieId: 0 },
      { ...liveCandidate(800009), title: "" },
      { ...liveCandidate(800010), src: reviewedPoster.src },
      null,
    ],
  };

  const wall = selectLoginPosters(response, () => 0.99);
  const newPosters = wall.filter(poster => !loginPosters.some(reviewed => reviewed.movieId === poster.movieId));
  assert.equal(wall.length, 20);
  assert.deepEqual(newPosters.map(poster => [poster.movieId, poster.koreanRating]), [
    [safeCandidate.movieId, "12"],
    [800005, "15"],
  ]);
  assert.equal(new Set(wall.map(poster => poster.src)).size, wall.length);
  assert.ok(newPosters.every(poster => existsSync(new URL(`../public${poster.fallbackSrc}`, import.meta.url))));
});

test("제외한 이미지가 실시간 응답에 포함되어도 같은 영화의 다른 포스터만 선택한다", () => {
  const allowedPoster = { ...liveCandidate(800001), koreanRating: "15" };
  const blockedPosters = [
    { ...allowedPoster, src: "https://image.tmdb.org/t/p/w500/qTXUI63I9pbsZbBRvn1gIXIcwKQ.jpg" },
    { ...liveCandidate(800002), src: "https://image.tmdb.org/t/p/w500/2wlzy9T4jsaFAqUtPQNwBj41DYN.jpg" },
  ];

  const wall = selectLoginPosters({ posters: [...blockedPosters, allowedPoster] }, () => 0.99);
  assert.equal(wall.length, 20);
  assert.equal(wall.find(poster => poster.movieId === allowedPoster.movieId)?.src, allowedPoster.src);
  assert.ok(wall.every(poster => !isExcludedLoginPosterPath(poster.src)));
  assert.ok(wall.every(poster => poster.movieId !== 800002));
});

test("최근 포스터를 불러오지 못해도 검토한 서로 다른 영화 20편을 새 배치로 표시한다", () => {
  const reviewedMovieIds = loginPosters.map(poster => poster.movieId);
  for (const response of [undefined, { posters: [] }, { posters: null }]) {
    const wall = selectLoginPosters(response, () => 0);
    const displayedMovieIds = wall.map(poster => poster.movieId);
    assert.equal(displayedMovieIds.length, 20);
    assert.deepEqual([...displayedMovieIds].sort(), [...reviewedMovieIds].sort());
    assert.notDeepEqual(displayedMovieIds, reviewedMovieIds);
  }
});
