import { createContext, useContext, type ComponentRef, type RefObject } from "react";
import type { View } from "react-native";
import type { TourPhase, TourStepId } from "./tour";

export interface GuideContextValue {
  isGuideVisible: boolean;
  phase: TourPhase;
  currentStep: TourStepId | null;
  targets: RefObject<Map<TourStepId, ComponentRef<typeof View>>>;
  showFirstVisitGuide: () => void;
  openGuide: () => void;
  closeGuide: () => void;
  showMenu: () => void;
  goNext: () => void;
  enterSteps: (steps: readonly TourStepId[]) => void;
  leaveSteps: (steps: readonly TourStepId[]) => void;
}

export const GuideContext = createContext<GuideContextValue | null>(null);

export function useGuide() {
  const guide = useContext(GuideContext);
  if (!guide) throw new Error("GuideProvider가 필요해요.");
  return guide;
}
