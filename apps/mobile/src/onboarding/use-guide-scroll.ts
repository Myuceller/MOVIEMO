import { useEffect, useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import { useGuide } from "./context";
import type { TourStepId } from "./tour";

// 안내 대상이 화면 아래에 있는 경우, 그 단계가 시작되면 대상 위치로 옮긴다.
export function useGuideScroll(step: TourStepId, scrollTo: (y: number) => void) {
  const { currentStep, isGuideVisible } = useGuide();
  const [y, setY] = useState<number>();
  useEffect(() => {
    if (currentStep === step && y !== undefined) scrollTo(y);
  }, [currentStep, step, y, scrollTo]);
  return {
    isScrollLocked: isGuideVisible,
    onTargetLayout: (event: LayoutChangeEvent) => setY(event.nativeEvent.layout.y),
  };
}
