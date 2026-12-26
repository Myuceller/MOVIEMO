import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExpoWebGLRenderingContext } from "expo-gl";
import { createFigureMotion } from "../src/figure/figure-motion";
import { createMeshRenderer } from "../src/figure/mesh-renderer";

// GPU 출력은 시뮬레이터에서 확인한다. 여기서는 업로드 횟수와 수명만 기록한다.
function recordBufferUsage(failAfterUploads?: number) {
  const buffers = new Set<object>();
  const poses: Float32Array[] = [];
  const uploads: number[] = [];
  let programs = 0;
  const context = {
    drawingBufferWidth: 340,
    drawingBufferHeight: 470,
    createProgram() {
      programs++;
      return {};
    },
    deleteProgram() { programs--; },
    getProgramParameter: () => true,
    createShader: () => ({}),
    createBuffer() {
      const buffer = {};
      buffers.add(buffer);
      return buffer;
    },
    bufferData(target: number, data: ArrayBufferView) {
      if (uploads.length === failAfterUploads) throw new Error("Buffer unavailable");
      uploads.push(data.byteLength);
    },
    deleteBuffer(buffer: object) { assert.ok(buffers.delete(buffer)); },
    uniform3fv(location: unknown, positions: Float32Array) { poses.push(positions.slice()); },
  };
  const gl = new Proxy(context, {
    get(target, key) {
      if (key in target) return Reflect.get(target, key);
      return () => undefined;
    },
  }) as unknown as ExpoWebGLRenderingContext;
  return { gl, uploads, poses, buffers, programCount: () => programs };
}

test("머리 회전과 안경 동작 중 메시를 다시 전송하지 않고, 손을 내리면 관절 업로드를 멈춘다", () => {
  const usage = recordBufferUsage();
  const motion = createFigureMotion();
  const renderer = createMeshRenderer(usage.gl);
  const uploadCount = usage.uploads.length;
  assert.ok(uploadCount > 0);
  assert.ok(usage.uploads.every(size => size > 0));

  renderer.draw(motion.sample(0, false));
  motion.lookAt(0.5, -0.2, 0);
  renderer.draw(motion.sample(120, false));
  assert.equal(usage.poses.length, 1);
  motion.tapGlasses(200);
  renderer.draw(motion.sample(690, false));
  const [rest, grip] = usage.poses;
  assert.equal(grip.length, 23 * 3);
  assert.ok(grip.every(Number.isFinite));
  assert.notDeepEqual(rest, grip);
  renderer.draw(motion.sample(1800, false));
  renderer.draw(motion.sample(2600, false));
  assert.equal(usage.uploads.length, uploadCount);
  assert.equal(usage.poses.length, 3);
  assert.deepEqual(usage.poses[2], rest);
  renderer.destroy();
  assert.equal(usage.buffers.size, 0);
  assert.equal(usage.programCount(), 0);
});

test("초기 메시 업로드가 중간에 실패해도 준비했던 버퍼와 프로그램을 모두 해제한다", () => {
  const usage = recordBufferUsage(2);
  assert.throws(() => createMeshRenderer(usage.gl), /Buffer unavailable/);
  assert.equal(usage.buffers.size, 0);
  assert.equal(usage.programCount(), 0);
});
