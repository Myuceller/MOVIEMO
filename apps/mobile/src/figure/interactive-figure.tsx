import { useI18n } from "@moviemo/i18n/client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { createFigureMotion } from "./figure-motion";
import { gazeFromTouch, headRegion, movedBeyondTap } from "./head-gesture";

interface FigureProps {
  width: number;
  height: number;
  active: boolean;
  onDrag: (dragging: boolean) => void;
  onHeadTap: () => void;
}

function touchPoint({ nativeEvent }: GestureResponderEvent) {
  return { x: nativeEvent.locationX, y: nativeEvent.locationY };
}

export const InteractiveFigure = memo(function InteractiveFigure({ width, height, active, onDrag, onHeadTap }: FigureProps) {
  const { t } = useI18n();
  const region = headRegion(height);
  const touchArea = { ...region, left: (width - region.width) / 2 };
  const [renderer, setRenderer] = useState<typeof import("./native-figure")>();
  const [motion] = useState(createFigureMotion);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const retriedFrame = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const showFrame = useCallback(() => setReady(true), []);
  const handleFailure = useCallback(() => {
    setReady(false);
    setFailed(true);
  }, []);

  // 안드로이드에서 카드 복귀 중 GL 표면을 잃으면 정지 이미지를 유지하며 한 번만 다시 준비한다.
  useEffect(() => {
    if (!active || !failed || !renderer || retriedFrame.current) return;
    const retry = setTimeout(() => {
      retriedFrame.current = true;
      setFailed(false);
    }, 180);
    return () => clearTimeout(retry);
  }, [active, failed, renderer]);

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
    const target = gazeFromTouch(point, height);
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
    if (!tapped) return;
    const eyeDistance = Math.abs(touchPoint(event).y / region.height - 0.5);
    if (eyeDistance < 0.1) motion.tapGlasses(performance.now());
    else onHeadTap();
  }

  return (
    <View style={[styles.frame, { width, height }]}>
      {renderer && !failed && (
        <renderer.NativeFigure
          stage={{ id: "figure", visible: active, left: 0, top: 0, width, height }}
          motion={motion} onReady={showFrame} onFailure={handleFailure}
        />
      )}
      {(!ready || failed || !active) && (
        <Image
          // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro 정적 이미지
          source={require("../../assets/figure.webp")}
          style={{ width, height }}
          resizeMode={width > height ? "contain" : "cover"}
          accessibilityLabel={t("유리 피규어")}
        />
      )}
      {ready && active && !failed && (
        <View
          accessible accessibilityRole="button" accessibilityLabel={t("취향 카드 보기")}
          accessibilityHint={t("머리를 드래그하면 시선이 따라와요.")}
          onAccessibilityTap={onHeadTap}
          style={[styles.touch, touchArea]}
          onStartShouldSetResponder={() => true}
          onResponderGrant={begin} onResponderMove={look} onResponderRelease={finish}
          onResponderTerminationRequest={() => false} onResponderTerminate={release}
        />
      )}
      {active && (!ready || failed) && (
        <Pressable accessibilityRole="button" accessibilityLabel={t("취향 카드 보기")}
          style={[styles.touch, touchArea]} onPress={onHeadTap} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { borderRadius: 32, overflow: "hidden", alignSelf: "center" },
  touch: { position: "absolute" },
});
