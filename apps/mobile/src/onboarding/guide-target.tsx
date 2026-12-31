import { useCallback, type ComponentRef, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useGuide } from "./context";
import type { TourStepId } from "./tour";

// 실제 화면의 요소를 안내 대상으로 등록한다. 겉모양과 터치는 바꾸지 않는다.
export function GuideTarget({ step, style, children }: {
  step: TourStepId;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { targets } = useGuide();
  const register = useCallback((view: ComponentRef<typeof View> | null) => {
    if (!view) return;
    const registered = targets.current;
    registered.set(step, view);
    return () => {
      if (registered.get(step) === view) registered.delete(step);
    };
  }, [step, targets]);
  return <View ref={register} collapsable={false} pointerEvents={children ? "auto" : "none"} style={style}>{children}</View>;
}
