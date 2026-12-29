import assert from "node:assert/strict";
import { test } from "node:test";
import { createVisibleRequest, type VisibleResult } from "../src/social/visible-request";

function setup(revalidateAccess: boolean) {
  const responses: Array<ReturnType<typeof Promise.withResolvers<string>>> = [];
  const states: VisibleResult<string>[] = [];
  const request = createVisibleRequest<string>({
    fetchData() {
      const next = Promise.withResolvers<string>();
      responses.push(next);
      return next.promise;
    },
    publish: state => states.push(state),
    describeError: error => ({ message: "조회 실패", retryable: error !== 404 }),
    revalidateAccess,
  });
  return { request, responses, states };
}

test("권한 확인 전에 메모를 가리고 이전 응답과 복귀 직후 통신 실패에도 되살리지 않는다", async () => {
  const { request, responses, states } = setup(true);
  const initial = request.load();
  responses[0].resolve("회원 메모");
  await initial;
  assert.equal(states.at(-1)?.status, "ready");
  const stale = request.load();
  request.changeVisibility(false);
  assert.deepEqual(states.at(-1), { status: "loading" });
  request.changeVisibility(true);
  responses[1].resolve("공개 철회 전 메모");
  await stale;
  assert.deepEqual(states.at(-1), { status: "loading" });
  responses[2].reject(new Error("offline"));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(states.at(-1), { status: "error", message: "조회 실패" });
  const retry = request.load();
  responses[3].reject(404);
  await retry;
  assert.equal(states.filter(state => state.status === "ready").length, 1);
});

test("차단 후 새 조회가 거절되면 뒤늦게 도착한 이전 조회가 공유 메모를 되살리지 않는다", async () => {
  const { request, responses, states } = setup(true);
  const stale = request.load();
  request.cancel();
  const blocked = request.load();
  responses[1].reject(404);
  await blocked;
  responses[0].resolve("차단 전 메모");
  await stale;
  assert.deepEqual(states, [{ status: "error", message: "조회 실패" }]);
});

test("공유 리스트를 열어 둔 채 재조회가 실패하면 이전 메모를 지우고 재시도하면 새 내용만 보인다", async () => {
  const { request, responses, states } = setup(true);
  const initial = request.load();
  responses[0].resolve("첫 메모");
  await initial;
  const refresh = request.load();
  responses[1].reject(503);
  await refresh;
  assert.deepEqual(states.at(-1), { status: "error", message: "조회 실패" });
  const retry = request.load();
  responses[2].resolve("새 메모");
  await retry;
  assert.deepEqual(states.at(-1), { status: "ready", data: "새 메모" });
});

test("일반 화면의 일시적 통신 오류는 작성 중인 내용을 유지하고 접근 거절 때는 가린다", async () => {
  const { request, responses, states } = setup(false);
  const initial = request.load();
  responses[0].resolve("편집 중");
  await initial;
  const offline = request.load();
  responses[1].reject(503);
  await offline;
  assert.deepEqual(states.at(-1), { status: "ready", data: "편집 중", refreshError: "조회 실패" });
  const denied = request.load();
  responses[2].reject(404);
  await denied;
  assert.deepEqual(states.at(-1), { status: "error", message: "조회 실패" });
});
