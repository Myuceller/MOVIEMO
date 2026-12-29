import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { startRatingGesture } from "../src/archive/rating-gesture";
import { fetchRatingPeers, indexPeerCounts, ratingPeersPath } from "../src/archive/rating-peers";
import { parseRatingInput, ratingCaption, roundRating } from "../src/archive/rating-value";

const touch = { locationX: 40, pageX: 70, pageY: 10 };

test("요약 기록에서 현재 영화와 미평가를 빼고 비교할 영화가 있는 점수만 조회한다", () => {
  const counts = indexPeerCounts([["a", 4.7], ["b", 4.7], ["c", null], ["d", 0]], "a");
  assert.equal(counts.get(47), 1);
  assert.equal(counts.get(0), 1);
  assert.equal(ratingPeersPath("a", 30, counts.get(30) ?? 0), null);
  assert.equal(ratingPeersPath("a&b", 0, 1), "/api/archive/rating-peers?ratingTenths=0&movieId=a%26b");
});

test("요약 모드에서는 비교할 점수의 영화와 감상만 인증해서 받고 잘못된 응답은 표시하지 않는다", async context => {
  const origin = "https://example.test";
  const controller = new AbortController();
  const movie = { id: "1", poster: "", title: "기록한 영화" };
  const log = { id: "a", watchedOn: "", spoiler: false, review: "" };
  const path = ratingPeersPath("film", 47, 1);
  assert.ok(path);
  let valid = true;
  const request = context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, origin + "/api/archive/rating-peers?ratingTenths=47&movieId=film");
    assert.equal(options.signal, controller.signal);
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer test-token");
    return Response.json({ peers: valid ? [{ movie, log }] : [{ movie: null }] });
  });
  assert.deepEqual(await fetchRatingPeers(origin, path, "test-token", controller.signal), [{ movie, log }]);
  valid = false;
  await assert.rejects(fetchRatingPeers(origin, path, "test-token", controller.signal), /영화 정보/);
  assert.equal(request.mock.callCount(), 2);
});

test("숫자 입력은 소수 키 종류와 상관없이 0.1점 단위이고 0점과 미평가는 다르다", () => {
  assert.equal(parseRatingInput("4.7"), 4.7);
  assert.equal(parseRatingInput("4,7"), 4.7);
  assert.equal(parseRatingInput(".5"), 0.5);
  assert.equal(parseRatingInput("9"), 5);
  assert.equal(parseRatingInput("0"), 0);
  assert.equal(roundRating(-0.1), 0);
  assert.equal(roundRating(5.1), 5);
  for (const text of ["", ".", ",", "a", "4..", "-1"]) assert.equal(parseRatingInput(text), null);
  assert.notEqual(ratingCaption(0), ratingCaption(null));
  assert.equal(ratingCaption(4.7), "오래 기억하고 싶어요");
});

test("별점 위 세로 스크롤과 대각선은 끝까지 점수를 바꾸지 않고 스크롤에 넘긴다", () => {
  for (const point of [{ pageX: 70, pageY: 80 }, { pageX: 77, pageY: 17 }]) {
    const gesture = startRatingGesture(touch, 200);
    assert.equal(gesture.preview(point), null);
    assert.equal(gesture.canYieldToScroll(), true);
    assert.equal(gesture.finish({ pageX: 188, pageY: 12 }), null);
    assert.equal(startRatingGesture(touch, 200).finish(point), null);
  }
});

test("별점 탭은 처음 누른 위치를 손을 뗄 때만 확정하고 가로 이동은 미리 본다", () => {
  const tap = startRatingGesture(touch, 200);
  const slightMove = { pageX: 75, pageY: 12 };
  assert.equal(tap.preview(slightMove), null);
  assert.equal(tap.finish(slightMove), 1);
  const drag = startRatingGesture(touch, 200);
  assert.equal(drag.preview({ pageX: 218, pageY: 12 }), 4.7);
  assert.equal(drag.canYieldToScroll(), false);
  assert.equal(drag.preview({ pageX: 1, pageY: 12 }), 0);
  assert.equal(drag.finish({ pageX: 250, pageY: 25 }), 5);
  assert.equal(startRatingGesture(touch, 0).finish(touch), null);
});

test("가로 드래그가 중단되면 뒤늦게 도착한 이동과 손 떼기 이벤트도 무시한다", () => {
  const drag = startRatingGesture(touch, 200);
  const moved = { pageX: 218, pageY: 12 };
  assert.equal(drag.preview(moved), 4.7);
  drag.cancel();
  assert.equal(drag.preview(moved), null);
  assert.equal(drag.finish(moved), null);
  assert.equal(drag.canYieldToScroll(), true);
});

test("영어로 입력한 쉼표 소수점과 0점·미평가가 각각의 별점 설명으로 이어진다", () => {
  const t = getTranslator("en");
  assert.equal(ratingCaption(parseRatingInput("4,7"), t), "One to remember");
  assert.equal(ratingCaption(parseRatingInput("0"), t), "Not for me");
  assert.equal(ratingCaption(parseRatingInput(""), t), "You haven't rated this yet");
});
