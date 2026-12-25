import assert from "node:assert/strict";
import { test } from "node:test";
import { createFigureMotion } from "../src/figure/figure-motion";

function assertClose(actual: number, expected: number, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≈ ${expected}`);
}

function assertPoint(point: Float32Array, expected: [number, number, number]) {
  assert.equal(point.length, 3);
  for (let axis = 0; axis < 3; axis++) {
    assertClose(point[axis], expected[axis]);
  }
}

test("첫 프레임은 손을 내리고 시작하고 같은 관절 버퍼를 사용해 원래 자세로 돌아간다", () => {
  const motion = createFigureMotion();
  const first = motion.sample(5000, false);
  assert.equal(first.yaw, 0);
  assert.equal(first.pitch, 0);
  assert.equal(first.hand, 0);
  assert.equal(first.slide, 0.9);
  assertPoint(first.armPose.W, [0.89, -2.92, -0.02]);
  const { joints } = first.armPose;
  assert.equal(joints.length, 60);
  const rest = joints.slice();
  motion.tapGlasses(5000);
  assert.equal(motion.sample(5500, false).armPose.joints, joints);
  assert.notDeepEqual(joints, rest);
  const final = motion.sample(6250, false);
  assert.equal(final.hand, 0);
  assert.equal(final.slide, 0);
  assert.deepEqual(joints, rest);
  assertClose(motion.sample(15_250, false).slide, 0.5);
  assert.equal(motion.sample(26_000, false).slide, 1);
});

test("손이 절반쯤 올라올 때 웹과 같은 팔꿈치 위치를 구하고 팔 길이를 유지한다", () => {
  const motion = createFigureMotion();
  motion.sample(0, false);
  motion.tapGlasses(0);
  const frame = motion.sample(212.5, false);
  assertClose(frame.hand, 0.5);
  const { E: elbow, W: wrist, C: center } = frame.armPose;
  // glass-figure.js의 armPose(0.5, 'side', 0.9)에서 얻은 좌표.
  assertPoint(elbow, [1.3807273, -1.858032, 0.1527006]);
  assertPoint(wrist, [0.6875, -1.638, 0.4859]);
  assertPoint(center, [0.6546505, -1.6438575, 0.4833143]);
  assertClose(Math.hypot(elbow[0] - 0.79, elbow[1] + 1.3, elbow[2] + 0.06), 0.84);
  assertClose(Math.hypot(elbow[0] - wrist[0], elbow[1] - wrist[1], elbow[2] - wrist[2]), 0.8);
});

test("안경 옆을 엄지와 검지로 잡고 세 번째 탭은 기존 동작 직후 코받침을 올린다", () => {
  const motion = createFigureMotion();
  motion.sample(0, false);
  motion.tapGlasses(0);
  motion.tapGlasses(100);
  motion.tapGlasses(200);
  const side = motion.sample(425, false);
  assert.equal(side.hand, 1);
  assertClose(side.slide, 0.9);
  assertPoint(side.armPose.joints.subarray(9, 12), [0.275, -0.117, 0.4448]);
  assertPoint(side.armPose.joints.subarray(21, 24), [0.275, 0.01, 0.4398]);

  // 첫 동작이 끝난 프레임을 건너뛰어도 1.25초 시점부터 다음 동작이 진행되어야 합니다.
  const bridge = motion.sample(1675, false);
  assert.equal(bridge.hand, 1);
  assertClose(bridge.slide, 0.6);
  assertPoint(bridge.armPose.joints.subarray(33, 36), [0, 0.005, 0.5132]);
  assert.equal(motion.sample(2500, false).hand, 0);
});

test("두 번째 탭은 동작을 중복 예약하지 않고 마지막 탭에서 4.5초 후 횟수를 초기화한다", () => {
  const motion = createFigureMotion();
  motion.sample(0, false);
  motion.tapGlasses(0);
  motion.tapGlasses(200);
  assert.equal(motion.sample(1800, false).hand, 0);
  motion.tapGlasses(4700);
  const contact = motion.sample(5125, false);
  assertPoint(contact.armPose.joints.subarray(21, 24), [0.275, 0.025, 0.4332]);
});

test("머리는 터치 방향을 따라가고 프레임 간격이 달라도 같은 시각의 회전과 복귀가 일치한다", () => {
  const fast = createFigureMotion();
  const slow = createFigureMotion();
  for (const motion of [fast, slow]) {
    motion.sample(0, false);
    motion.lookAt(1.3, 1.4, 0);
  }
  for (let timeMs = 10; timeMs < 200; timeMs += 10) {
    fast.sample(timeMs, false);
  }
  const fastFrame = fast.sample(200, false);
  const slowFrame = slow.sample(200, false);
  assert.ok(fastFrame.yaw > 0 && fastFrame.pitch < 0);
  assertClose(fastFrame.yaw, slowFrame.yaw);
  assertClose(fastFrame.pitch, slowFrame.pitch);
  for (const motion of [fast, slow]) {
    const held = motion.sample(2200, false);
    assertClose(held.yaw, 0.85);
    assertClose(held.pitch, -0.5);
    motion.release(2200);
  }
  for (let timeMs = 2220; timeMs < 2400; timeMs += 20) {
    fast.sample(timeMs, false);
  }
  assertClose(fast.sample(2400, false).yaw, slow.sample(2400, false).yaw);
  assertClose(fastFrame.pitch, slowFrame.pitch);
  assertClose(fastFrame.pulse, slowFrame.pulse);
  assertClose(fast.sample(4300, false).yaw, 0);
  assertClose(fastFrame.pitch, 0);
});

test("오래 멈춰 있어도 드래그를 시작한 순간부터 고개가 서서히 돌아간다", () => {
  const motion = createFigureMotion();
  motion.sample(0, true);
  motion.lookAt(1, 1, 5000);
  const start = motion.sample(5000, true);
  assert.equal(start.yaw, 0);
  assert.equal(start.pitch, 0);
  const next = motion.sample(5016, true);
  assert.ok(next.yaw > 0 && next.yaw < 0.85);
  assert.ok(next.pitch < 0 && next.pitch > -0.5);
});

test("프레임 사이에 드래그 방향을 바꾸고 놓아도 각 입력 시점에 그렸을 때와 자세가 같다", () => {
  const frequent = createFigureMotion();
  const sparse = createFigureMotion();
  for (const motion of [frequent, sparse]) {
    motion.sample(0, false);
    motion.lookAt(1, 0, 0);
  }
  frequent.sample(8, false);
  frequent.lookAt(0, 1, 8);
  sparse.lookAt(0, 1, 8);
  frequent.sample(16, false);
  frequent.release(16);
  sparse.release(16);

  const expected = frequent.sample(32, false);
  const actual = sparse.sample(32, false);
  assert.ok(actual.yaw > 0 && actual.pitch < 0);
  assertClose(actual.yaw, expected.yaw);
  assertClose(actual.pitch, expected.pitch);
  assertClose(actual.pulse, expected.pulse);
});

test("안경을 올리는 동안은 시선을 고정하고 동작이 끝난 직후부터 드래그를 받는다", () => {
  const motion = createFigureMotion();
  motion.tapGlasses(0);
  motion.lookAt(1, 0, 500);
  assert.equal(motion.sample(1200, false).yaw, 0);
  motion.lookAt(-1, 0, 1250);
  assert.ok(motion.sample(1300, false).yaw < 0);
});

test("동작 줄이기는 호흡과 빛의 맥동, 안경 반동을 없애고 필요한 손동작은 유지한다", () => {
  const motion = createFigureMotion();
  motion.sample(0, false);
  motion.tapGlasses(0);
  const full = motion.sample(775, false);
  assertClose(full.time, 0.775);
  assertClose(full.slide, -0.1);
  assertClose(full.breath, Math.sin(0.775 * 1.25) * 0.012);
  assertClose(full.pulse, 0.12 + 0.12 * Math.sin(0.775 * 1.6));
  const reduced = motion.sample(775, true);
  assert.equal(reduced.breath, 0);
  assert.equal(reduced.pulse, 0);
  assert.equal(reduced.slide, 0);
  assert.equal(reduced.hand, 1);
});

test("정지한 피규어는 입력 즉시 깨어나고 손과 시선이 멈추면 쉬며 해제한 리스너를 다시 부르지 않는다", () => {
  const motion = createFigureMotion();
  let wakeCount = 0;
  const unsubscribe = motion.onInput(() => { wakeCount++; });
  motion.sample(0, false);
  assert.equal(motion.isMoving(), false);
  motion.lookAt(0.8, 0.3, 0);
  assert.equal(wakeCount, 1);
  assert.equal(motion.isMoving(), true);
  motion.sample(250, false);
  motion.release(250);
  assert.equal(wakeCount, 2);
  motion.sample(4000, false);
  assert.equal(motion.isMoving(), false);
  motion.tapGlasses(5000);
  assert.equal(wakeCount, 3);
  assert.equal(motion.isMoving(), true);
  motion.sample(10_000, true);
  assert.equal(motion.isMoving(), false);
  unsubscribe();
  motion.lookAt(1, 0, 10_000);
  assert.equal(wakeCount, 3);
});
