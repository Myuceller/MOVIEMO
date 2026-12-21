import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, PixelRatio, Platform, View } from "react-native";
import { File } from "expo-file-system";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { createMeshRenderer } from "./mesh-renderer";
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

// 기기 배율과 무관하게 안경 테두리에 충분한 해상도를 유지하고 큰 화면의 비용을 제한한다.
const HARDWARE_RENDERING = {
  maxPixels: Platform.OS === "android" ? 160_000 : 320_000,
  activeFrameMs: 1000 / 60,
  waitForPreviousFrame: false,
};
const SOFTWARE_RENDERING = {
  maxPixels: 100_000,
  activeFrameMs: 1000 / 30,
  waitForPreviousFrame: true,
};
const SOFTWARE_RENDERER_NAME = /software renderer|swiftshader|llvmpipe/i;
const IDLE_FRAME_MS = 1000 / 15;

export function NativeFigure({ stage, motion, onReady, onFailure }: NativeFigureProps) {
  const animation = useRef<ReturnType<typeof startRenderer> | null>(null);
  const [rendering, setRendering] = useState(HARDWARE_RENDERING);
  const scale = Math.min(PixelRatio.get(), Math.sqrt(rendering.maxPixels / (stage.width * stage.height)));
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
      // GLView는 생성할 때 버퍼 크기가 정해진다. 소프트웨어 렌더러에서만 메시 업로드 전에 줄인다.
      if (rendering === HARDWARE_RENDERING && SOFTWARE_RENDERER_NAME.test(gl.getParameter(gl.RENDERER))) {
        setRendering(SOFTWARE_RENDERING);
        return;
      }
      animation.current = startRenderer(gl, motion, { id, visible }, rendering, onReady, onFailure);
    } catch (error) {
      if (__DEV__) console.info("3D initialization failed", error);
      onFailure(id);
    }
  }, [id, motion, onFailure, onReady, rendering, visible]);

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
        key={rendering.maxPixels}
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
  { activeFrameMs, waitForPreviousFrame }: typeof HARDWARE_RENDERING,
  onFirstFrame: (id: string) => void,
  onFailure: (id: string) => void,
) {
  const renderer = createMeshRenderer(gl);
  let active = AppState.currentState !== "background";
  let { id, visible } = initialStage;
  let disposed = false;
  let reducedMotion = false;
  let frameId: number | undefined;
  let nextFrameMs = 0;
  let ready = false;
  let validated = false;
  let needsWarmup = Platform.OS === "ios";
  let warmingUp = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  function requestFrame() {
    idleTimer = undefined;
    if (disposed || !active || !visible || warmingUp || frameId !== undefined) return;
    frameId = requestAnimationFrame(draw);
  }

  function syncAnimation() {
    if (idleTimer !== undefined) clearTimeout(idleTimer);
    if ((!active || !visible) && frameId !== undefined) {
      cancelAnimationFrame(frameId);
      frameId = undefined;
    }
    nextFrameMs = 0;
    requestFrame();
  }

  function handleError(error: unknown) {
    if (disposed) return;
    if (__DEV__) console.info("3D frame failed", error);
    dispose();
    onFailure(id);
  }

  function revealFrame() {
    if (disposed || !active || !visible) return;
    // getError는 GPU를 기다리므로 탭을 다시 열 때는 이미 확인한 컨텍스트를 그대로 쓴다.
    if (!validated && gl.getError() !== gl.NO_ERROR) throw new Error("첫 프레임을 그릴 수 없어요.");
    validated = true;
    ready = true;
    onFirstFrame(id);
  }

  function draw(nowMs: number) {
    frameId = undefined;
    if (disposed || !active || !visible) return;
    if (nowMs + 0.5 >= nextFrameMs) {
      try {
        // CPU로 그릴 때 이전 프레임이 쌓이면 손을 뗀 뒤에도 과거 좌표가 뒤늦게 표시된다.
        if (waitForPreviousFrame && ready) gl.flushEXP();
        renderer.draw(motion.sample(performance.now(), reducedMotion));
        gl.endFrameEXP();
        if (needsWarmup) {
          needsWarmup = false;
          warmingUp = true;
          void waitForFirstDraw(gl).then(() => {
            warmingUp = false;
            revealFrame();
            syncAnimation();
          }).catch(handleError);
          return;
        }
        if (!ready) revealFrame();
        if (!motion.isMoving()) {
          if (!reducedMotion) {
            nextFrameMs = nowMs + IDLE_FRAME_MS;
            idleTimer = setTimeout(requestFrame, IDLE_FRAME_MS - activeFrameMs);
          }
          return;
        }
        nextFrameMs = Math.max(nextFrameMs + activeFrameMs, nowMs + activeFrameMs / 2);
      } catch (error) {
        handleError(error);
        return;
      }
    }
    requestFrame();
  }

  const appSubscription = AppState.addEventListener("change", (state) => {
    active = state === "active";
    syncAnimation();
  });
  const unsubscribeInput = motion.onInput(() => {
    if (idleTimer !== undefined || frameId === undefined) syncAnimation();
  });
  function setReducedMotion(enabled: boolean) {
    reducedMotion = enabled;
    syncAnimation();
  }
  const motionSubscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReducedMotion);
  void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion);
  function dispose() {
    if (disposed) return;
    disposed = true;
    unsubscribeInput();
    if (idleTimer !== undefined) clearTimeout(idleTimer);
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
