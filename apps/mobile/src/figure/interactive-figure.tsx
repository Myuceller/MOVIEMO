import { memo, useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { createFigureMotion } from "./figure-motion";
import { gazeFromTouch, headRegion, movedBeyondTap } from "./head-gesture";

interface FigureProps {
  size: number;
  active: boolean;
  onDrag: (dragging: boolean) => void;
}

function touchPoint({ nativeEvent }: GestureResponderEvent) {
  return { x: nativeEvent.locationX, y: nativeEvent.locationY };
}

export const InteractiveFigure = memo(function InteractiveFigure({ size, active, onDrag }: FigureProps) {
  const [renderer, setRenderer] = useState<typeof import("./native-figure")>();
  const [motion] = useState(createFigureMotion);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const showFrame = useCallback(() => setReady(true), []);
  const handleFailure = useCallback(() => setFailed(true), []);

  // 첫 화면은 정적 이미지로 열고, 가이드가 닫혀 실제로 보일 때만 GL과 메시를 준비한다.
  useEffect(() => {
    if (!active || renderer || failed) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      void import("./native-figure").then(module => {
        if (!cancelled) setRenderer(module);
      }).catch(() => {
        if (!cancelled) handleFailure();
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [active, renderer, failed, handleFailure]);

  const release = useCallback(() => {
    if (!start.current) return;
    start.current = null;
    motion.release(performance.now());
    onDrag(false);
  }, [motion, onDrag]);

  useEffect(() => {
    if (!active || failed) release();
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") release();
    });
    return () => {
      subscription.remove();
      release();
    };
  }, [active, failed, release]);

  function look(event: GestureResponderEvent) {
    if (!start.current) return;
    if (event.nativeEvent.touches.length > 1) {
      release();
      return;
    }
    const point = touchPoint(event);
    if (movedBeyondTap(start.current, point)) moved.current = true;
    const target = gazeFromTouch(point, size);
    motion.lookAt(target.x, target.y, performance.now());
  }

  function begin(event: GestureResponderEvent) {
    start.current = touchPoint(event);
    moved.current = false;
    onDrag(true);
    look(event);
  }

  function finish(event: GestureResponderEvent) {
    const tapped = start.current && !moved.current && !movedBeyondTap(start.current, touchPoint(event));
    release();
    if (tapped) motion.tapGlasses(performance.now());
  }

  return (
    <View style={[styles.frame, { width: size, height: size }]}>
      {renderer && !failed && (
        <renderer.NativeFigure
          stage={{ id: "figure", visible: active, left: 0, top: 0, width: size, height: size }}
          motion={motion} onReady={showFrame} onFailure={handleFailure}
        />
      )}
      {(!ready || failed || !active) && (
        <Image
          // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro 정적 이미지
          source={require("../../assets/figure.webp")}
          style={{ width: size, height: size }}
          accessibilityLabel="유리 피규어"
        />
      )}
      {ready && active && !failed && (
        <View
          accessible accessibilityRole="button" accessibilityLabel="유리 피규어 안경 만지기"
          accessibilityHint="머리를 드래그하면 시선이 따라와요."
          onAccessibilityTap={() => motion.tapGlasses(performance.now())}
          style={[styles.touch, headRegion(size)]}
          onStartShouldSetResponder={() => true}
          onResponderGrant={begin} onResponderMove={look} onResponderRelease={finish}
          onResponderTerminationRequest={() => false} onResponderTerminate={release}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { borderRadius: 32, overflow: "hidden", alignSelf: "center" },
  touch: { position: "absolute" },
});
