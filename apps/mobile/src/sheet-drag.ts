import { useRef } from "react";
import { Animated, useAnimatedValue, useWindowDimensions, type GestureResponderEvent } from "react-native";

const dismissDistance = 110;
const flickDistance = 30;
const flickSpeed = 0.8; // px/ms

/**
 * 아래에서 올라온 창을 윗부분을 끌어 닫는다. handlers는 손잡이와 제목 줄에, style은 창 전체에 붙인다.
 * 닫기 전에 다시 물어야 하면(canSlide: false) 창을 제자리에 둔 채 onDismiss를 부른다.
 */
export function useSheetDrag({ onDismiss, canSlide = true, disabled = false }: {
  onDismiss: () => void;
  canSlide?: boolean;
  disabled?: boolean;
}) {
  const offset = useAnimatedValue(0);
  const { height } = useWindowDimensions();
  const start = useRef({ y: 0, time: 0 });

  function settle() {
    Animated.spring(offset, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
  }

  function release({ nativeEvent }: GestureResponderEvent) {
    const distance = nativeEvent.pageY - start.current.y;
    const speed = distance / Math.max(1, nativeEvent.timestamp - start.current.time);
    const isDismissing = distance > dismissDistance || (distance > flickDistance && speed > flickSpeed);
    if (!isDismissing) return settle();
    if (!canSlide) {
      settle();
      onDismiss();
      return;
    }
    Animated.timing(offset, { toValue: height, duration: 180, useNativeDriver: true })
      .start(() => onDismiss());
  }

  return {
    style: { transform: [{ translateY: offset }] },
    // 닫기 버튼처럼 안쪽에 있는 버튼은 자기 터치를 먼저 가져간다.
    handlers: {
      onStartShouldSetResponder: () => !disabled,
      onResponderGrant: ({ nativeEvent }: GestureResponderEvent) => {
        start.current = { y: nativeEvent.pageY, time: nativeEvent.timestamp };
      },
      onResponderMove: ({ nativeEvent }: GestureResponderEvent) => {
        offset.setValue(Math.max(0, nativeEvent.pageY - start.current.y));
      },
      onResponderRelease: release,
      onResponderTerminationRequest: () => false,
      onResponderTerminate: settle,
    },
  };
}
