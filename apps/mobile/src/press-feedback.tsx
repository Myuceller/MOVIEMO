import { createContext, useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Pressable, useAnimatedValue } from "react-native";

const MotionEnabled = createContext(false);
const AnimatedButton = Animated.createAnimatedComponent(Pressable);

export function useMotionEnabled() {
  return useContext(MotionEnabled);
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", reduced => {
      pending = false;
      setEnabled(!reduced);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (pending) setEnabled(!reduced);
    }).catch(() => {});
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);
  return <MotionEnabled.Provider value={enabled}>{children}</MotionEnabled.Provider>;
}

// 기존 터치 영역과 접근성 속성을 유지하고 레이아웃에 영향을 주지 않는 크기만 바꾼다.
export function FeedbackButton({
  style, onPressIn, onPressOut, ...props
}: ComponentProps<typeof Pressable>) {
  const motionEnabled = useMotionEnabled();
  const scale = useAnimatedValue(1);
  const [pressed, setPressed] = useState(false);
  const buttonStyle = typeof style === "function" ? style({ pressed }) : style;
  const animate = motionEnabled && !props.disabled;

  function showPress(isPressed: boolean) {
    if (typeof style === "function") setPressed(isPressed);
    if (!animate) {
      scale.setValue(1);
      return;
    }
    Animated.timing(scale, {
      toValue: isPressed ? 0.95 : 1,
      duration: isPressed ? 75 : 150,
      useNativeDriver: true,
      isInteraction: false,
    }).start();
  }

  return (
    <AnimatedButton
      {...props}
      style={[buttonStyle, animate && { transform: [{ scale }] }]}
      onPressIn={event => {
        showPress(true);
        onPressIn?.(event);
      }}
      onPressOut={event => {
        showPress(false);
        onPressOut?.(event);
      }}
    />
  );
}
