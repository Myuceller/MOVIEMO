import { useCallback, useEffect, useRef } from "react";
import { AccessibilityInfo, AppState, PixelRatio, Platform, View } from "react-native";
import { File } from "expo-file-system";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import createRenderer from "../../../web/public/glass-figure/glass-figure-renderer";
import { createFigureMotion } from "./figure-motion";

export type FigureMotion = ReturnType<typeof createFigureMotion>;
export interface Stage {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  visible: boolean;
}

interface NativeFigureProps {
  stage: Stage;
  motion: FigureMotion;
  onReady: (id: string) => void;
  onFailure: (id: string) => void;
}

// 레이 마칭 비용은 픽셀 수에 비례한다. 화면 배율과 무관하게 작은 버퍼를 GPU로 확대한다.
const MAX_RENDER_PIXELS = 120_000;
const ACTIVE_FRAME_MS = 1000 / 60;
const IDLE_FRAME_MS = 1000 / 30;

export function NativeFigure({ stage, motion, onReady, onFailure }: NativeFigureProps) {
  const animation = useRef<ReturnType<typeof startRenderer> | null>(null);
  const scale = Math.min(1, Math.sqrt(MAX_RENDER_PIXELS / (stage.width * stage.height)));
  const magnification = PixelRatio.get() / scale;
  const { id, visible } = stage;

  useEffect(() => {
    animation.current?.setStage(id, visible);
  }, [id, visible]);

  useEffect(() => () => {
    animation.current?.dispose();
    animation.current = null;
  }, []);

  const start = useCallback((gl: ExpoWebGLRenderingContext) => {
    animation.current?.dispose();
    animation.current = null;
    try {
      animation.current = startRenderer(gl, motion, { id, visible }, onReady, onFailure);
    } catch (error) {
      if (__DEV__) console.info("3D initialization failed", error);
      onFailure(id);
    }
  }, [id, motion, onFailure, onReady, visible]);

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: stage.left,
        top: stage.top,
        width: stage.width,
        height: stage.height,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderRadius: 32,
        opacity: visible ? 1 : 0,
      }}
    >
      <GLView
        msaaSamples={0}
        onContextCreate={start}
        style={{
          width: stage.width / magnification,
          height: stage.height / magnification,
          transform: [{ scale: magnification }],
        }}
      />
    </View>
  );
}

// iOS에서 첫 draw 호출은 셰이더 컴파일이 끝나기 전에 반환된다.
// GL 큐에서 작은 영역 하나만 비동기로 읽어 JS와 화면 전환을 막지 않고 완료를 기다린다.
async function waitForFirstDraw(gl: ExpoWebGLRenderingContext) {
  const snapshot = await GLView.takeSnapshotAsync(gl, {
    rect: { x: 0, y: 0, width: 8, height: 8 },
    format: "png",
  });
  const temporaryFile = new File(snapshot.localUri);
  if (temporaryFile.exists) temporaryFile.delete();
}

function startRenderer(
  gl: ExpoWebGLRenderingContext,
  motion: FigureMotion,
  initialStage: Pick<Stage, "id" | "visible">,
  onFirstFrame: (id: string) => void,
  onFailure: (id: string) => void,
) {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const canvas = { width, height, nativeGL: true, getContext: () => gl };
  const instance = createRenderer(canvas, new Float32Array([1, 75 / 255, 33 / 255]));
  if (!instance) {
    throw new Error("3D 렌더러를 시작할 수 없어요.");
  }

  const renderer = instance;
  let active = AppState.currentState !== "background";
  let { id, visible } = initialStage;
  let disposed = false;
  let reducedMotion = false;
  let frameId: number | undefined;
  let nextFrameMs = 0;
  let ready = false;
  let needsWarmup = Platform.OS === "ios";
  let warmingUp = false;
  let previousYaw = 0;
  let previousPitch = 0;

  function syncAnimation() {
    if (disposed) return;
    if (frameId !== undefined) cancelAnimationFrame(frameId);
    frameId = undefined;
    if (active && visible && !warmingUp) {
      nextFrameMs = 0;
      frameId = requestAnimationFrame(draw);
    }
  }

  function handleError(error: unknown) {
    if (disposed) return;
    if (__DEV__) console.info("3D frame failed", error);
    dispose();
    onFailure(id);
  }

  function draw(nowMs: number) {
    if (disposed || !active || !visible) return;
    if (nowMs + 0.5 >= nextFrameMs) {
      try {
        const frame = motion.sample(nowMs, reducedMotion);
        renderer.draw({
          ...frame, width, height, shift: 0, zoom: width / height > 1.05 ? 1 : 1.22,
        });
        gl.endFrameEXP();
        if (needsWarmup) {
          needsWarmup = false;
          warmingUp = true;
          void waitForFirstDraw(gl).then(() => {
            warmingUp = false;
            syncAnimation();
          }, handleError);
          return;
        }
        if (!ready) {
          if (gl.getError() !== gl.NO_ERROR) throw new Error("첫 프레임을 그릴 수 없어요.");
          ready = true;
          onFirstFrame(id);
        }
        const isTurning = Math.abs(frame.yaw - previousYaw) + Math.abs(frame.pitch - previousPitch) > 0.001;
        previousYaw = frame.yaw;
        previousPitch = frame.pitch;
        const interval = frame.hand > 0 || isTurning ? ACTIVE_FRAME_MS : IDLE_FRAME_MS;
        nextFrameMs = Math.max(nextFrameMs + interval, nowMs + interval / 2);
      } catch (error) {
        handleError(error);
        return;
      }
    }
    frameId = requestAnimationFrame(draw);
  }

  const appSubscription = AppState.addEventListener("change", (state) => {
    active = state === "active";
    syncAnimation();
  });
  const motionSubscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
    reducedMotion = enabled;
  });
  void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { reducedMotion = enabled; });
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (frameId !== undefined) cancelAnimationFrame(frameId);
    appSubscription.remove();
    motionSubscription.remove();
    renderer.destroy();
  }
  syncAnimation();
  return {
    setStage(nextId: string, isVisible: boolean) {
      if (id === nextId && visible === isVisible) return;
      id = nextId;
      visible = isVisible;
      ready = false;
      syncAnimation();
    },
    dispose,
  };
}
