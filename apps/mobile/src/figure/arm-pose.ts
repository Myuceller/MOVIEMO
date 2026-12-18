type Vector = readonly [number, number, number];

export type GlassesGrip = "side" | "bridge";

// 렌더러의 uniform 순서대로 팔꿈치, 손목, 손의 중심, 손가락 관절을 보관합니다.
export type ArmPose = {
  E: Float32Array;
  W: Float32Array;
  C: Float32Array;
  joints: Float32Array;
};

export const shoulder: Vector = [0.79, -1.3, -0.06];
const upperArmLength = 0.84;
const forearmLength = 0.8;
const handScale = 1.4;
const knuckleOffsets = [0.165, 0.175, 0.165, 0.15];
const fingerOffsets = [0.045, 0.015, -0.015, -0.043];
const fingerLengths = [0.15, 0.165, 0.15, 0.12];

function offset(point: Vector, direction: Vector, amount: number): Vector {
  return [
    point[0] + direction[0] * amount,
    point[1] + direction[1] * amount,
    point[2] + direction[2] * amount,
  ];
}

function unit([x, y, z]: Vector): Vector {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

function dot(left: Vector, right: Vector) {
  return left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
}

function cross(left: Vector, right: Vector): Vector {
  return [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0],
  ];
}

function bendFinger(base: Vector, tip: Vector, length: number, outward: Vector): Vector {
  const delta = offset(tip, base, -1);
  const distance = Math.hypot(...delta);
  const height = Math.sqrt(Math.max(0, length * length - distance * distance)) / 2;
  return offset(offset(base, delta, 0.5), unit(outward), height);
}

type HandShape = {
  wrist: Vector;
  direction: Vector;
  normal: Vector;
  grip?: GlassesGrip;
  thumbTarget?: Vector;
  fingerTargets?: readonly (Vector | undefined)[];
  curls: readonly [number, number, number, number];
};

// 손목 기준의 국소 좌표를 사용해 세 자세를 한 번씩만 계산합니다.
function buildHand(shape: HandShape) {
  const { wrist, normal } = shape;
  const forward = unit(shape.direction);
  const palm = unit(offset(normal, forward, -dot(normal, forward)));
  const side = cross(palm, forward);

  function local(along: number, across: number, depth: number): Vector {
    return [
      forward[0] * along + side[0] * across + palm[0] * depth,
      forward[1] * along + side[1] * across + palm[1] * depth,
      forward[2] * along + side[2] * across + palm[2] * depth,
    ];
  }

  const thumbStart = offset(wrist, local(0.02, 0.03, 0), handScale);
  const thumbBase = offset(wrist, local(0.07, 0.075, 0.02), handScale);
  let thumbMiddle: Vector;
  let thumbTip: Vector;
  if (shape.thumbTarget) {
    thumbTip = shape.thumbTarget;
    thumbMiddle = bendFinger(thumbBase, thumbTip, 0.135 * handScale, offset(side, palm, -0.6));
  } else if (shape.grip === "bridge") {
    thumbMiddle = offset(thumbBase, unit(local(0.55, 0, 0.85)), 0.075 * handScale);
    thumbTip = offset(thumbMiddle, unit(local(0.25, -0.85, 0.3)), 0.06 * handScale);
  } else {
    thumbMiddle = offset(thumbBase, unit(local(0.55, 0.65, 0.3)), 0.075 * handScale);
    thumbTip = offset(thumbMiddle, unit(local(0.7, 0.35, 0.45)), 0.06 * handScale);
  }

  // 엄지부터 새끼손가락까지 각 네 점을 연속된 xyz로 넘깁니다.
  const joints = [...thumbStart, ...thumbBase, ...thumbMiddle, ...thumbTip];
  for (let finger = 0; finger < 4; finger++) {
    const across = fingerOffsets[finger];
    const start = offset(wrist, local(0.02, across * 0.55, 0), handScale);
    const base = offset(wrist, local(knuckleOffsets[finger], across, 0), handScale);
    const length = fingerLengths[finger] * handScale;
    const target = shape.fingerTargets?.[finger];
    let middle: Vector;
    let tip: Vector;
    if (target) {
      tip = target;
      middle = bendFinger(base, tip, length, local(0, 0, -1));
    } else {
      const curl = shape.curls[finger];
      const firstAngle = curl * 1.45;
      const secondAngle = firstAngle + curl * 1.7;
      const firstDirection = local(Math.cos(firstAngle), 0, Math.sin(firstAngle));
      const secondDirection = local(Math.cos(secondAngle), 0, Math.sin(secondAngle));
      middle = offset(base, firstDirection, length * 0.55);
      tip = offset(middle, secondDirection, length * 0.45);
    }
    joints.push(...start, ...base, ...middle, ...tip);
  }
  return { wrist, center: offset(wrist, forward, 0.17 * handScale), joints };
}

const restingHand = buildHand({
  wrist: [shoulder[0] + 0.1, shoulder[1] - 1.62, shoulder[2] + 0.04],
  direction: [0.03, -1, 0.06],
  normal: [-1, 0, 0.15],
  curls: [0.25, 0.3, 0.35, 0.4],
});

const bridge: Vector = [0, 0.035, 0.5];
const bridgeDirection = unit([-0.25, 0.9, -0.36]);
const contactHands = {
  side: buildHand({
    wrist: [0.275 + 0.15 * handScale, -0.01 - 0.215 * handScale, 0.42 + 0.08 * handScale],
    direction: [-0.3, 0.93, -0.08],
    normal: [0, 0, 1],
    thumbTarget: [0.275, -0.072, 0.425],
    fingerTargets: [[0.275, 0.055, 0.42]],
    curls: [0, 0.25, 0.38, 0.5],
  }),
  bridge: buildHand({
    wrist: offset(bridge, bridgeDirection, -0.335 * handScale),
    direction: bridgeDirection,
    normal: [0, -0.38, -0.92],
    grip: "bridge",
    fingerTargets: [undefined, bridge],
    curls: [1, 0, 1, 1],
  }),
};

function solveElbow(elbow: Float32Array, wristX: number, wristY: number, wristZ: number) {
  const dx = wristX - shoulder[0];
  const dy = wristY - shoulder[1];
  const dz = wristZ - shoulder[2];
  const distance = Math.hypot(dx, dy, dz);
  const reach = Math.min(distance, upperArmLength + forearmLength - 0.002);
  const axisX = dx / distance;
  const axisY = dy / distance;
  const axisZ = dz / distance;
  const along = (upperArmLength ** 2 - forearmLength ** 2 + reach ** 2) / (2 * reach);
  const height = Math.sqrt(Math.max(upperArmLength ** 2 - along ** 2, 0));

  // 팔꿈치가 몸 바깥쪽을 향하도록 어깨와 손목을 이은 축에 수직인 방향을 구합니다.
  const projection = 0.85 * axisX - 0.5 * axisY - 0.1 * axisZ;
  const poleX = 0.85 - projection * axisX;
  const poleY = -0.5 - projection * axisY;
  const poleZ = -0.1 - projection * axisZ;
  const scale = height / (Math.hypot(poleX, poleY, poleZ) || 1);
  elbow[0] = shoulder[0] + axisX * along + poleX * scale;
  elbow[1] = shoulder[1] + axisY * along + poleY * scale;
  elbow[2] = shoulder[2] + axisZ * along + poleZ * scale;
}

export function createArmPose(): ArmPose {
  const pose = {
    E: new Float32Array(3),
    W: new Float32Array(restingHand.wrist),
    C: new Float32Array(restingHand.center),
    joints: new Float32Array(restingHand.joints),
  };
  solveElbow(pose.E, ...restingHand.wrist);
  return pose;
}

export function updateArmPose(pose: ArmPose, hand: number, grip: GlassesGrip, slide: number) {
  const target = contactHands[grip];
  const lower = -0.05 * slide;
  const forward = 0.022 * slide;
  const swing = Math.sin(hand * Math.PI) * 0.22;
  const rest = restingHand.joints;
  const contact = target.joints;
  const { joints } = pose;
  for (let x = 0; x < joints.length; x += 3) {
    const y = x + 1;
    const z = x + 2;
    joints[x] = rest[x] + (contact[x] - rest[x]) * hand;
    joints[y] = rest[y] + (contact[y] + lower - rest[y]) * hand;
    joints[z] = rest[z] + (contact[z] + forward - rest[z]) * hand + swing;
  }

  const start = restingHand.wrist;
  const end = target.wrist;
  const wristX = start[0] + (end[0] - start[0]) * hand;
  const wristY = start[1] + (end[1] + lower - start[1]) * hand;
  const wristZ = start[2] + (end[2] + forward - start[2]) * hand + swing;
  pose.W[0] = wristX;
  pose.W[1] = wristY;
  pose.W[2] = wristZ;
  solveElbow(pose.E, wristX, wristY, wristZ);

  const center = restingHand.center;
  pose.C[0] = center[0] + (target.center[0] - center[0]) * hand;
  pose.C[1] = center[1] + (target.center[1] + lower - center[1]) * hand;
  pose.C[2] = center[2] + (target.center[2] + forward - center[2]) * hand + swing;
}
