import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Animated, BackHandler, Easing, useAnimatedValue, type StyleProp, type ViewStyle } from "react-native";
import { useMotionEnabled } from "./press-feedback";

const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
const easeOut = Easing.bezier(0, 0, 0.58, 1);
const easeIn = Easing.bezier(0.42, 0, 1, 1);
export const deckEase = Easing.bezier(0.28, 0.65, 0.32, 1);

export function useTabOffset(selectedIndex: number, tabWidth: number) {
  const enabled = useMotionEnabled();
  const position = useAnimatedValue(selectedIndex);
  useEffect(() => {
    if (!enabled) {
      position.setValue(selectedIndex);
      return;
    }
    const movement = Animated.timing(position, {
      toValue: selectedIndex, duration: 380, easing: ease,
      useNativeDriver: true, isInteraction: false,
    });
    movement.start();
    return () => movement.stop();
  }, [enabled, position, selectedIndex]);
  return useMemo(() => Animated.multiply(position, tabWidth), [position, tabWidth]);
}

// 마운트 직후 한 번만 시작한다. 이미 표시한 카드나 탭을 다시 숨기지 않는다.
export function useEntrance(durationMs: number, delayMs = 0, easing = ease) {
  const enabled = useMotionEnabled();
  const progress = useAnimatedValue(enabled ? 0 : 1);
  useEffect(() => {
    if (!enabled) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1, duration: durationMs, delay: delayMs, easing,
      useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [durationMs, delayMs, enabled, progress, easing]);
  return progress;
}

// 닫기, 안드로이드 뒤로가기, 스와이프가 겹쳐도 한 화면만 닫는다.
export function useTasteDismiss(onClose: () => void, durationMs: number) {
  const enabled = useMotionEnabled();
  const exit = useAnimatedValue(0);
  const closing = useRef(false);
  const dismiss = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (!enabled) {
      onClose();
      return;
    }
    Animated.timing(exit, {
      toValue: 1, duration: durationMs, easing: easeIn,
      useNativeDriver: true, isInteraction: false,
    }).start(({ finished }) => {
      if (finished) onClose();
    });
  }, [durationMs, enabled, exit, onClose]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [dismiss]));
  useEffect(() => () => exit.stopAnimation(), [exit]);
  return { exit, closing, dismiss };
}

interface RevealProps {
  index: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function TasteResult({ index, children, style }: RevealProps) {
  const entry = useEntrance(220, Math.min(2, index) * 35, easeOut);
  const opacity = entry.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] });
  const translateY = entry.interpolate({ inputRange: [0, 1], outputRange: [9, 0] });
  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

export function UnfoldingCard({ index, children }: RevealProps) {
  const entry = useEntrance(320, Math.min(2, index) * 45, easeOut);
  const opacity = entry.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] });
  const translateY = entry.interpolate({ inputRange: [0, 1], outputRange: [18, 0] });
  const rotateY = entry.interpolate({ inputRange: [0, 1], outputRange: ["-28deg", "0deg"] });
  return (
    <Animated.View style={{ flex: 1, opacity, transform: [{ perspective: 800 }, { translateY }, { rotateY }] }}>
      {children}
    </Animated.View>
  );
}
