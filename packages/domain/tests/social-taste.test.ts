import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSharedCounts, getProfileTasteFacts } from "../src/social-taste";

test("공개 프로필의 호환용 0건과 친구 목록의 숨김 표시는 같은 문구를 쓴다", () => {
  const ratingsOnly = { ratedCount: 0, reviewCount: 0, shareReviews: false };
  assert.equal(describeSharedCounts(ratingsOnly), "평가 0편");
  assert.equal(describeSharedCounts({ ratedCount: 0, reviewCount: null }), "평가 0편");
  assert.equal(describeSharedCounts({ ratedCount: 0, shareRatings: false, reviewCount: 1 }), "리뷰 1개");
  assert.equal(describeSharedCounts({ ...ratingsOnly, shareRatings: false }), "관람 사실만 공개");
});

const profile = { canViewCollection: true };
const taste = {
  favouriteGenres: ["드라마", "코미디"],
  averageRating: 3.76,
  topRated: { title: "영화 A", rating: 5 },
  sharedCount: 2,
};

test("공개된 친구 취향은 장르와 별점, 최고점 영화, 공통 영화 수를 같은 순서로 보여준다", () => {
  assert.deepEqual(getProfileTasteFacts({ profile, taste }), [
    { label: "가장 많이 본 장르", value: "드라마 · 코미디" },
    { label: "평균 별점", value: "3.8점" },
    { label: "가장 높게 준 영화", value: "영화 A · 5.0점" },
    { label: "나와 같이 본 영화", value: "2편" },
  ]);
});

test("공개 권한이 없거나 이전 서버에서 요약을 보내지 않으면 취향을 표시하지 않는다", () => {
  assert.deepEqual(getProfileTasteFacts({ profile: { canViewCollection: false }, taste }), []);
  assert.deepEqual(getProfileTasteFacts({ profile, taste: null }), []);
  assert.deepEqual(getProfileTasteFacts({ profile }), []);
});

test("비어 있는 취향과 본인의 공통 편수는 숨기고 0점과 0편은 유지한다", () => {
  const emptyTaste = { favouriteGenres: [], averageRating: null, topRated: null, sharedCount: null };
  assert.deepEqual(getProfileTasteFacts({ profile, taste: emptyTaste }), []);
  const zeroTaste = { ...emptyTaste, averageRating: 0, sharedCount: 0 };
  assert.deepEqual(getProfileTasteFacts({ profile, taste: zeroTaste }), [
    { label: "평균 별점", value: "0.0점" },
    { label: "나와 같이 본 영화", value: "0편" },
  ]);
});
