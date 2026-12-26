// Run with node apps/mobile/scripts/prepare-figure-mesh.mjs after changing the
// neutral pose in apps/web/public/glass-figure/glass-figure-renderer.js.
import { writeFileSync } from "node:fs";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

function clampUnit(value) {
  return Math.max(0, Math.min(1, value));
}

function smoothUnion(first, second, radius) {
  const blend = clampUnit(0.5 + (0.5 * (second - first)) / radius);
  return second + (first - second) * blend - radius * blend * (1 - blend);
}

function smoothCut(surface, hole, radius) {
  return -smoothUnion(-surface, hole, radius);
}

function length(x, y, z) {
  return Math.sqrt(x * x + y * y + z * z);
}

function ellipsoid(x, y, z, radiusX, radiusY, radiusZ) {
  const unitX = x / radiusX;
  const unitY = y / radiusY;
  const unitZ = z / radiusZ;
  const distance = length(unitX, unitY, unitZ);
  if (distance === 0) return -Math.min(radiusX, radiusY, radiusZ);
  return (distance * (distance - 1)) / length(unitX / radiusX, unitY / radiusY, unitZ / radiusZ);
}

function capsule(startX, startY, startZ, endX, endY, endZ, radius) {
  const dx = endX - startX;
  const dy = endY - startY;
  const dz = endZ - startZ;
  const squaredLength = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const px = x - startX;
    const py = y - startY;
    const pz = z - startZ;
    const progress = clampUnit((px * dx + py * dy + pz * dz) / squaredLength);
    return length(px - dx * progress, py - dy * progress, pz - dz * progress) - radius;
  };
}

const nose = capsule(0, 0.07, 0.405, 0, -0.12, 0.482, 0.024);
const neck = capsule(0, -0.4, -0.04, 0, -0.9, -0.08, 0.15);
const leftArm = capsule(-0.83, -1.36, -0.06, -0.9, -2.6, -0.04, 0.2);
const trapezius = capsule(0.11, -0.74, -0.11, 0.5, -1, -0.11, 0.07);
const collarbone = capsule(0.08, -1.035, 0.165, 0.58, -0.975, 0.065, 0.026);
const temple = capsule(0.265, 0.03, 0.395, 0.41, 0.05, -0.04, 0.014);

function headDistance(x, y, z) {
  let head = ellipsoid(x, y - 0.12, z + 0.03, 0.4, 0.46, 0.47);
  head = smoothUnion(head, ellipsoid(x, y + 0.17, z - 0.08, 0.285, 0.35, 0.33), 0.16);
  head = smoothUnion(head, ellipsoid(x, y + 0.405, z - 0.245, 0.09, 0.07, 0.08), 0.11);
  head = smoothUnion(head, ellipsoid(x - 0.13, y - 0.09, z - 0.375, 0.12, 0.028, 0.05), 0.09);
  head = smoothUnion(head, nose(x, y, z), 0.045);
  head = smoothUnion(head, length(x, y + 0.143, z - 0.482) - 0.029, 0.06);
  head = smoothUnion(head, length(x - 0.03, y + 0.166, z - 0.448) - 0.017, 0.045);
  head = smoothCut(head, length(x - 0.165, y + 0.005, z - 0.48) - 0.08, 0.09);

  head = smoothUnion(head, ellipsoid(x, y + 0.262, z - 0.377, 0.1, 0.021, 0.042), 0.03);
  head = smoothUnion(head, ellipsoid(x, y + 0.303, z - 0.372, 0.086, 0.026, 0.042), 0.03);
  head = smoothCut(head, ellipsoid(x, y + 0.283, z - 0.425, 0.104, 0.005, 0.03), 0.012);
  head = smoothCut(head, ellipsoid(x, y + 0.215, z - 0.462, 0.012, 0.026, 0.018), 0.02);

  const earX = (x - 0.398) * 0.985 - (y + 0.045) * 0.17;
  const earY = (x - 0.398) * 0.17 + (y + 0.045) * 0.985;
  let ear = ellipsoid(earX, earY - 0.015, z + 0.04, 0.026, 0.1, 0.058);
  ear = smoothUnion(ear, ellipsoid(earX + 0.004, earY + 0.095, z + 0.028, 0.02, 0.034, 0.026), 0.03);
  ear = smoothCut(ear, ellipsoid(earX - 0.03, earY - 0.02, z + 0.032, 0.024, 0.062, 0.03), 0.018);
  return smoothUnion(head, ear, 0.022);
}

function bodyDistance(x, y, z) {
  const side = Math.abs(x);
  let body = neck(x, y, z);
  if (y > -0.7) body = smoothUnion(headDistance(side, y, z), body, 0.1);
  if (y > -0.4) return body;

  // The right arm and fingers follow the live pose, so only the shoulder is baked.
  let chest = ellipsoid(x, y + 1.28, z + 0.06, 0.86, 0.34, 0.32);
  chest = smoothUnion(chest, length(side - 0.77, y + 1.27, z + 0.06) - 0.25, 0.2);
  chest = smoothUnion(chest, leftArm(x, y, z), 0.12);
  chest = smoothUnion(chest, ellipsoid(x, y + 1.84, z, 0.76, 0.78, 0.38), 0.25);
  chest = smoothUnion(chest, trapezius(side, y, z), 0.17);
  chest = smoothUnion(chest, collarbone(side, y, z), 0.07);
  return smoothUnion(body, chest, 0.22);
}

function boxDistance(x, y) {
  return length(Math.max(0, x), Math.max(0, y), 0) + Math.min(0, Math.max(x, y));
}

function glassesDistance(x, y, z) {
  const side = Math.abs(x);
  const depth = 0.472 - side * side * 1.1;
  const opening = boxDistance(Math.abs(side - 0.155) - 0.07, Math.abs(y + 0.01) - 0.03) - 0.022;
  const bridge = boxDistance(side - 0.045, Math.abs(y - 0.024) - 0.018);
  const band = Math.min(Math.abs(opening - 0.011) - 0.011, bridge);
  const rim = length(Math.max(0, band), Math.max(0, Math.abs(z - depth) - 0.01), 0) - 0.007;
  return smoothUnion(rim, temple(side, y, z), 0.015);
}

function sampleAxis(start, ...segments) {
  const coordinates = [start];
  for (const [end, count] of segments) {
    for (let step = 1; step <= count; step++) {
      coordinates.push(start + ((end - start) * step) / count);
    }
    start = end;
  }
  return coordinates;
}

function mirroredAxis(...segments) {
  const positive = sampleAxis(0, ...segments);
  return [...positive.slice(1).reverse().map(value => -value), ...positive];
}

function surfaceNormal(distance, [x, y, z]) {
  const step = 0.002;
  const dx = distance(x + step, y, z) - distance(x - step, y, z);
  const dy = distance(x, y + step, z) - distance(x, y - step, z);
  const dz = distance(x, y, z + step) - distance(x, y, z - step);
  const magnitude = length(dx, dy, dz);
  return [dx / magnitude, dy / magnitude, dz / magnitude];
}

// Surface nets place one vertex in each cell intersecting the surface.
// Each bit of the corner number selects the lower or upper sample on one axis.
const corners = Array.from({ length: 8 }, (_, index) => [index & 1, (index >> 1) & 1, index >> 2]);
const edges = [];
for (let corner = 0; corner < 8; corner++) {
  for (const bit of [1, 2, 4]) {
    if ((corner & bit) === 0) edges.push([corner, corner + bit]);
  }
}

function intersectionCenter(samples, lower, upper) {
  const center = [0, 0, 0];
  let count = 0;
  for (const [start, end] of edges) {
    if ((samples[start] < 0) === (samples[end] < 0)) continue;
    const progress = samples[start] / (samples[start] - samples[end]);
    for (let axis = 0; axis < 3; axis++) {
      center[axis] += corners[start][axis] + progress * (corners[end][axis] - corners[start][axis]);
    }
    count++;
  }
  return center.map((sum, axis) => lower[axis] + (upper[axis] - lower[axis]) * (sum / count));
}

function buildSurface(distance, [xs, ys, zs]) {
  const strides = [1, xs.length, xs.length * ys.length];
  const offsets = corners.map(([x, y, z]) => x + y * strides[1] + z * strides[2]);
  const field = new Float64Array(xs.length * ys.length * zs.length);
  let offset = 0;
  for (const z of zs) {
    for (const y of ys) {
      for (const x of xs) field[offset++] = distance(x, y, z);
    }
  }

  const vertices = [];
  const indices = [];
  const cells = new Int32Array(field.length).fill(-1);
  const samples = new Float64Array(8);
  for (let z = 0; z < zs.length - 1; z++) {
    for (let y = 0; y < ys.length - 1; y++) {
      for (let x = 0; x < xs.length - 1; x++) {
        const cell = x + y * strides[1] + z * strides[2];
        let inside = 0;
        for (let corner = 0; corner < 8; corner++) {
          samples[corner] = field[cell + offsets[corner]];
          if (samples[corner] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        const position = intersectionCenter(samples, [xs[x], ys[y], zs[z]], [xs[x + 1], ys[y + 1], zs[z + 1]]);
        cells[cell] = vertices.length;
        vertices.push([...position, ...surfaceNormal(distance, position)]);

        // A sign change on an edge joins the surrounding four cells. Order
        // their vertices cyclically, reversing when the edge enters the solid.
        for (let axis = 0; axis < 3; axis++) {
          if ((samples[0] < 0) === (samples[1 << axis] < 0)) continue;
          const row = strides[(axis + 1) % 3];
          const column = strides[(axis + 2) % 3];
          const a = cells[cell];
          const b = cells[cell - row];
          const c = cells[cell - row - column];
          const d = cells[cell - column];
          if (samples[0] < 0) indices.push(a, b, c, a, c, d);
          else indices.push(a, d, c, a, c, b);
        }
      }
    }
  }
  return { vertices, indices };
}

function simplifySurface({ vertices, indices }, targetTriangles) {
  // Normal changes protect small features such as the lips and rounded rims.
  const positions = new Float32Array(vertices.flatMap(vertex => vertex.slice(0, 3)));
  const normals = new Float32Array(vertices.flatMap(vertex => vertex.slice(3)));
  const normalWeights = [1, 1, 1];
  const maxRelativeError = 0.003;
  const [simplifiedIndices] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(indices),
    positions,
    3,
    normals,
    3,
    normalWeights,
    null,
    targetTriangles * 3,
    maxRelativeError,
  );
  // compactMesh rewrites indices in place and returns the old-to-new vertex map.
  const [remap, vertexCount] = MeshoptSimplifier.compactMesh(simplifiedIndices);
  const compactVertices = new Array(vertexCount);
  remap.forEach((newIndex, oldIndex) => {
    if (newIndex < vertexCount) compactVertices[newIndex] = vertices[oldIndex];
  });
  return encodeMesh(compactVertices, Array.from(simplifiedIndices));
}

function encodeMesh(vertices, indices) {
  if (vertices.length > 35000) throw new Error("Mesh exceeds the mobile vertex budget");
  const vertexData = Buffer.alloc(vertices.length * 12);
  vertices.forEach((vertex, index) => {
    vertex.forEach((value, component) => {
      if (!Number.isFinite(value)) throw new Error(`Invalid vertex ${index}`);
      const scale = component < 3 ? 10000 : 32767;
      vertexData.writeInt16LE(Math.round(value * scale), index * 12 + component * 2);
    });
  });
  validateSurface(vertexData, indices);
  const indexData = Buffer.alloc(indices.length * 2);
  indices.forEach((index, offset) => indexData.writeUInt16LE(index, offset * 2));
  return { vertices: vertexData.toString("base64"), indices: indexData.toString("base64") };
}

// Check the packed coordinates. Rounding can collapse thin triangles even
// when the original floating-point vertices are distinct.
function validateSurface(vertexData, indices) {
  const vertices = Array.from({ length: vertexData.length / 12 }, (_, index) =>
    Array.from({ length: 6 }, (_, component) => vertexData.readInt16LE(index * 12 + component * 2)),
  );
  const directedEdges = new Set();
  for (let offset = 0; offset < indices.length; offset += 3) {
    const triangle = indices.slice(offset, offset + 3);
    const [a, b, c] = triangle.map(index => vertices[index]);
    const [bx, by, bz] = b.map((value, axis) => value - a[axis]);
    const [cx, cy, cz] = c.map((value, axis) => value - a[axis]);
    const normal = [by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx];
    let orientation = 0;
    for (let axis = 0; axis < 3; axis++) {
      orientation += normal[axis] * (a[axis + 3] + b[axis + 3] + c[axis + 3]);
    }
    if (orientation <= 0) throw new Error(`Collapsed or inverted triangle ${offset / 3}`);
    for (let edge = 0; edge < 3; edge++) {
      const start = triangle[edge];
      const end = triangle[(edge + 1) % 3];
      const key = start * 65536 + end;
      if (directedEdges.has(key)) throw new Error(`Overlapping faces at edge ${start} - ${end}`);
      directedEdges.add(key);
    }
  }
  for (const key of directedEdges) {
    const start = Math.floor(key / 65536);
    const end = key % 65536;
    if (!directedEdges.has(end * 65536 + start)) throw new Error(`Open edge ${start} - ${end}`);
  }
}

// Concentrate samples around the mouth, nose, ears and the narrow rims.
const bodySurface = buildSurface(bodyDistance, [
  mirroredAxis([0.11, 9], [0.24, 5], [0.46, 12], [1.18, 13]),
  sampleAxis(
    -2.9,
    [-1.55, 19],
    [-0.54, 28],
    [-0.35, 9],
    [-0.32, 3],
    [-0.25, 10],
    [0.14, 25],
    [0.63, 17],
  ),
  sampleAxis(-0.56, [-0.12, 15], [0.05, 12], [0.3, 9], [0.55, 19]),
]);
const glassesSurface = buildSurface(glassesDistance, [
  mirroredAxis([0.28, 40], [0.45, 23]),
  sampleAxis(-0.105, [0.09, 24]),
  sampleAxis(-0.07, [0.375, 49], [0.51, 21]),
]);
await MeshoptSimplifier.ready;
const data = JSON.stringify({
  body: simplifySurface(bodySurface, 14000),
  glasses: simplifySurface(glassesSurface, 4800),
});
if (data.length > 350000) throw new Error("Mesh exceeds the 350 KB asset budget");
writeFileSync(new URL("../src/figure/figure-mesh.json", import.meta.url), data);
console.log("Saved figure-mesh.json", data.length, "bytes");
