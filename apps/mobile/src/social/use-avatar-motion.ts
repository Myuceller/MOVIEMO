import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, AppState, Easing } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { avatarDuration, avatarPulses } from "./avatar-design";

// 여러 프로필이 동시에 보여도 앱 활성 상태와 동작 줄이기 설정을 한 번씩만 구독한다.
const listeners = new Set<() => void>();
let stopObserving: (() => void) | undefined;
let motionAllowed = false;

function observeMotion() {
  let active = AppState.currentState === "active";
  let reduced = true;
  let awaitingPreference = true;

  function notify() {
    const allowed = active && !reduced;
    if (motionAllowed === allowed) return;
    motionAllowed = allowed;
    listeners.forEach(listener => listener());
  }

  function updatePreference(value: boolean) {
    awaitingPreference = false;
    reduced = value;
    notify();
  }

  const appListener = AppState.addEventListener("change", state => {
    active = state === "active";
    notify();
  });
  const motionListener = AccessibilityInfo.addEventListener("reduceMotionChanged", updatePreference);
  void AccessibilityInfo.isReduceMotionEnabled().then(value => {
    if (awaitingPreference) updatePreference(value);
  }).catch(() => undefined);

  return () => {
    awaitingPreference = false;
    appListener.remove();
    motionListener.remove();
    motionAllowed = false;
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  stopObserving ??= observeMotion();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopObserving?.();
      stopObserving = undefined;
    }
  };
}

function sparkle(pulse: Animated.AnimatedInterpolation<number>) {
  return {
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] }) }],
  };
}

function animatedStyles(clock: Animated.Value, hasMetal: boolean, rotation: number) {
  const badge = clock.interpolate(avatarPulses.badge);
  const aura = hasMetal ? clock.interpolate(avatarPulses.aura) : null;
  return {
    badge: {
      transform: [
        { translateY: badge.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) },
        { rotate: badge.interpolate({ inputRange: [0, 1], outputRange: [rotation + "deg", rotation - 8 + "deg"] }) },
      ],
    },
    echo: sparkle(clock.interpolate(avatarPulses.echo)),
    glint: hasMetal ? sparkle(clock.interpolate(avatarPulses.glint)) : undefined,
    aura: aura && {
      opacity: aura.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
      transform: [{ scale: aura.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.05] }) }],
    },
  };
}

export function useAvatarMotion(hasMetal: boolean, rotation: number) {
  const focused = useIsFocused();
  const allowed = useSyncExternalStore(subscribe, () => motionAllowed);
  const [clock] = useState(() => new Animated.Value(0));
  const [completed, setCompleted] = useState(false);
  const duration = avatarDuration(hasMetal);
  const styles = useMemo(() => animatedStyles(clock, hasMetal, rotation), [clock, hasMetal, rotation]);

  useEffect(() => {
    if (!allowed || !focused) return;
    clock.setValue(0);
    const animation = Animated.timing(clock, {
      toValue: duration, duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    // 웹처럼 세 번 재생한 후에는 별빛과 후광이 기본 밝기로 남는다.
    let cancelled = false;
    animation.start(({ finished }) => {
      if (finished && !cancelled) setCompleted(true);
    });
    return () => {
      cancelled = true;
      animation.stop();
      setCompleted(false);
    };
  }, [allowed, focused, clock, duration]);

  return allowed && focused && !completed ? styles : undefined;
}
