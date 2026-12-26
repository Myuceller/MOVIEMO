import assert from "node:assert/strict";
import { test } from "node:test";
import { gazeFromTouch, headRegion, movedBeyondTap } from "../src/figure/head-gesture";
import { createFigureMotion } from "../src/figure/figure-motion";

test("화면 크기가 달라도 눈 중심, 양옆 스크롤 여백, 드래그 방향을 유지한다", () => {
  for (const size of [284, 353, 385]) {
    const region = headRegion(size);
    const center = { x: region.width / 2, y: region.height / 2 };
    assert.deepEqual(gazeFromTouch(center, size), { x: 0, y: 0 });
    assert.equal(region.top + center.y, size * 0.315);
    assert.ok(region.left > size / 4);
    const target = gazeFromTouch({ x: center.x + size / 2, y: center.y - size / 2 }, size);
    const motion = createFigureMotion();
    motion.lookAt(target.x, target.y, 0);
    const turning = motion.sample(500, false);
    assert.ok(turning.yaw > 0.7 && turning.pitch > 0.4);
    motion.release(500);
    const resting = motion.sample(2000, false);
    assert.ok(Math.abs(resting.yaw) < 0.01 && Math.abs(resting.pitch) < 0.01);
  }
});

test("짧은 안경 탭과 8포인트보다 큰 드래그를 구분한다", () => {
  const start = { x: 15, y: 15 };
  assert.equal(movedBeyondTap(start, { x: 23, y: 15 }), false);
  assert.equal(movedBeyondTap(start, { x: 21, y: 21 }), true);
});
