import { File, Paths } from "expo-file-system";
import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from "react";
import type { View } from "react-native";
import { GuideContext } from "./context";
import { guideSteps, initialGuideState, markGuideSeen, openGuideFrom } from "./guide";
import { GuideMenu } from "./guide-menu";
import {
  currentStepOf, features, firstPhase, nextPhase, type FeatureId, type TourPhase, type TourStepId,
} from "./tour";

export { useGuide } from "./context";
export { GuideOverlay } from "./guide-overlay";
export { GuideTarget } from "./guide-target";
export { useGuideScroll } from "./use-guide-scroll";

function openMarker(filename: string) {
  return new File(Paths.document, filename);
}

export function GuideProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => initialGuideState(openMarker));
  const [phase, setPhase] = useState<TourPhase>(firstPhase);
  const [visited, setVisited] = useState<FeatureId[]>([]);
  const targets = useRef(new Map<TourStepId, ComponentRef<typeof View>>());
  const isGuideVisible = state === "open";

  const showFirstVisitGuide = useCallback(() => {
    setState(current => openGuideFrom(current, "home"));
  }, []);

  const openGuide = useCallback(() => {
    setPhase(firstPhase);
    setVisited([]);
    setState(current => openGuideFrom(current, "manual"));
  }, []);

  const closeGuide = useCallback(() => {
    setState("closed");
    setPhase(firstPhase);
    markGuideSeen(openMarker);
  }, []);

  const showMenu = useCallback(() => setPhase({ kind: "menu" }), []);

  function goNext() {
    if (phase.kind === "feature") setVisited(current => [...current, phase.id]);
    const next = nextPhase(phase);
    if (!next) return closeGuide();
    // 기본 안내를 마쳤으면 여기서 앱을 종료해도 처음부터 다시 띄우지 않는다.
    if (next.kind === "ask") markGuideSeen(openMarker);
    setPhase(next);
  }

  // 대상이 있는 화면이 열리면 그 단계로 넘어가고, 안내를 끝내기 전에 닫히면 이전 단계로 돌아간다.
  const enterSteps = useCallback((steps: readonly TourStepId[]) => {
    const first = guideSteps.findIndex(step => step.id === steps[0]);
    setPhase(current => current.kind === "basic" && current.index === first - 1
      ? { kind: "basic", index: first } : current);
  }, []);

  const leaveSteps = useCallback((steps: readonly TourStepId[]) => {
    const first = guideSteps.findIndex(step => step.id === steps[0]);
    setPhase(current => current.kind === "basic" && steps.includes(guideSteps[current.index].id)
      ? { kind: "basic", index: Math.max(0, first - 1) } : current);
  }, []);

  return (
    <GuideContext.Provider value={{
      isGuideVisible, phase, currentStep: isGuideVisible ? currentStepOf(phase) : null, targets,
      showFirstVisitGuide, openGuide, closeGuide, showMenu, goNext, enterSteps, leaveSteps,
    }}>
      {children}
      {isGuideVisible && (phase.kind === "ask" || phase.kind === "menu") && (
        <GuideMenu isAsking={phase.kind === "ask"} visited={visited} onMenu={showMenu} onClose={closeGuide}
          onSelect={id => setPhase({ kind: "feature", id, isSequential: false })}
          onSelectAll={() => setPhase({ kind: "feature", id: features[0].id, isSequential: true })} />
      )}
    </GuideContext.Provider>
  );
}
