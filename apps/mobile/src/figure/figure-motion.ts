import { createArmPose, updateArmPose, type ArmPose, type GlassesGrip } from "./arm-pose";

export type FigureFrame = {
  yaw: number;
  pitch: number;
  pulse: number;
  breath: number;
  time: number;
  slide: number;
  hand: number;
  armPose: ArmPose;
};

const gestureDurationMs = 1250;
const tapWindowMs = 4500;
const slideDurationMs = 18_000;
const springStiffness = 92;
const halfDamping = 15 / 2;
const angularFrequency = Math.sqrt(springStiffness - halfDamping ** 2);

function ease(progress: number) {
  const bounded = Math.max(0, Math.min(1, progress));
  return bounded * bounded * (3 - 2 * bounded);
}

export function createFigureMotion() {
  const frame: FigureFrame = {
    yaw: 0,
    pitch: 0,
    pulse: 0,
    breath: 0,
    time: 0,
    slide: 0.9,
    hand: 0,
    armPose: createArmPose(),
  };
  let targetYaw = 0;
  let targetPitch = 0;
  let yawVelocity = 0;
  let pitchVelocity = 0;
  let touchPulse = 0;
  let lastTimeMs: number | null = null;
  let lastTapMs = -Infinity;
  let tapCount = 0;
  let grip: GlassesGrip = "side";
  let queuedBridge = false;
  let gestureStartMs: number | null = null;
  let initialSlide = frame.slide;
  let contactSlide = frame.slide;
  let wake: (() => void) | undefined;

  function onInput(listener: () => void) {
    wake = listener;
    return () => {
      if (wake === listener) wake = undefined;
    };
  }

  function isMoving() {
    return gestureStartMs !== null || touchPulse > 0.02 ||
      Math.abs(frame.yaw - targetYaw) + Math.abs(frame.pitch - targetPitch) > 0.001 ||
      Math.abs(yawVelocity) + Math.abs(pitchVelocity) > 0.01;
  }

  // 입력 전까지는 이전 목표를 따라가야 대기 시간이 새 방향의 회전에 더해지지 않습니다.
  function lookAt(x: number, y: number, nowMs: number) {
    advanceClock(nowMs);
    if (gestureStartMs !== null) {
      return;
    }
    targetYaw = 0.85 * Math.max(-1, Math.min(1, x));
    targetPitch = -0.5 * Math.max(-1, Math.min(1, y));
    wake?.();
  }

  function release(nowMs: number) {
    advanceClock(nowMs);
    if (gestureStartMs !== null) {
      return;
    }
    targetYaw = 0;
    targetPitch = 0;
    touchPulse = 1;
    wake?.();
  }

  // 감쇠 스프링의 해를 두 축에 적용해 화면 주사율이 달라도 같은 시각의 자세를 맞춥니다.
  function advanceHead(elapsedMs: number) {
    touchPulse *= Math.exp(-2.2 * elapsedMs / 1000);
    if (elapsedMs >= 3000) {
      frame.yaw = targetYaw;
      frame.pitch = targetPitch;
      yawVelocity = 0;
      pitchVelocity = 0;
      return;
    }
    for (let remainingMs = elapsedMs; remainingMs > 0; remainingMs -= 50) {
      const seconds = Math.min(remainingMs, 50) / 1000;
      const decay = Math.exp(-halfDamping * seconds);
      const sine = decay * Math.sin(angularFrequency * seconds) / angularFrequency;
      const cosine = decay * Math.cos(angularFrequency * seconds);
      const positionFactor = cosine + halfDamping * sine;
      const velocityFactor = cosine - halfDamping * sine;
      const yawOffset = frame.yaw - targetYaw;
      const pitchOffset = frame.pitch - targetPitch;
      frame.yaw = targetYaw + positionFactor * yawOffset + sine * yawVelocity;
      frame.pitch = targetPitch + positionFactor * pitchOffset + sine * pitchVelocity;
      yawVelocity = velocityFactor * yawVelocity - springStiffness * sine * yawOffset;
      pitchVelocity = velocityFactor * pitchVelocity - springStiffness * sine * pitchOffset;
    }
  }

  function startGesture(nowMs: number, nextGrip: GlassesGrip) {
    grip = nextGrip;
    gestureStartMs = nowMs;
    initialSlide = frame.slide;
    contactSlide = Math.max(initialSlide, 0.6);
    targetYaw = 0;
    targetPitch = -0.03;
    queuedBridge = false;
  }

  function advanceClock(nowMs: number) {
    let cursorMs = lastTimeMs ?? nowMs;
    // 프레임 사이에 첫 동작이 끝나도 남은 시간만큼 다음 동작을 바로 진행합니다.
    while (gestureStartMs !== null && nowMs >= gestureStartMs + gestureDurationMs) {
      const endMs = gestureStartMs + gestureDurationMs;
      advanceHead(endMs - cursorMs);
      cursorMs = endMs;
      frame.slide = 0;
      gestureStartMs = null;
      targetPitch = 0;
      if (queuedBridge) {
        startGesture(endMs, "bridge");
      }
    }
    const elapsedMs = Math.max(0, nowMs - cursorMs);
    advanceHead(elapsedMs);
    if (gestureStartMs === null) {
      frame.slide = Math.min(1, frame.slide + elapsedMs / slideDurationMs);
    }
    lastTimeMs = Math.max(nowMs, cursorMs);
  }

  function tapGlasses(nowMs: number) {
    advanceClock(nowMs);
    tapCount = nowMs - lastTapMs < tapWindowMs ? tapCount + 1 : 1;
    lastTapMs = nowMs;
    const nextGrip = tapCount >= 3 ? "bridge" : "side";
    if (gestureStartMs === null) {
      startGesture(nowMs, nextGrip);
    } else if (nextGrip === "bridge") {
      queuedBridge = true;
    }
    wake?.();
  }

  function updateGesture(progress: number, reduceMotion: boolean) {
    if (progress < 0.34) {
      frame.hand = ease(progress / 0.34);
      frame.slide = initialSlide + (contactSlide - initialSlide) * frame.hand;
    } else if (progress < 0.56) {
      frame.hand = 1;
      frame.slide = contactSlide * (1 - ease((progress - 0.34) / 0.22));
    } else if (progress < 0.68) {
      frame.hand = 1;
      const settleProgress = (progress - 0.56) / 0.12;
      frame.slide = reduceMotion ? 0 : -0.1 * Math.sin(settleProgress * Math.PI);
    } else {
      frame.hand = 1 - ease((progress - 0.68) / 0.32);
      frame.slide = 0;
    }
  }

  // 렌더러가 즉시 읽도록 프레임과 관절 버퍼를 재사용합니다.
  function sample(nowMs: number, reduceMotion: boolean): FigureFrame {
    advanceClock(nowMs);
    const previousHand = frame.hand;
    if (gestureStartMs === null) {
      frame.hand = 0;
    } else {
      updateGesture((nowMs - gestureStartMs) / gestureDurationMs, reduceMotion);
    }
    if (previousHand > 0 || frame.hand > 0) {
      updateArmPose(frame.armPose, frame.hand, grip, frame.slide);
    }
    frame.time = nowMs / 1000;
    frame.pulse = touchPulse + (reduceMotion ? 0 : 0.12 + 0.12 * Math.sin(frame.time * 1.6));
    frame.breath = reduceMotion ? 0 : Math.sin(frame.time * 1.25) * 0.012;
    return frame;
  }

  return { lookAt, release, tapGlasses, sample, onInput, isMoving };
}
