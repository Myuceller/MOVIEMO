import { File, Paths } from "expo-file-system";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { initialGuideState, markGuideSeen, openGuideFrom } from "./guide";
import { FirstRecordGuide } from "./first-record-guide";

interface GuideContextValue {
  isGuideVisible: boolean;
  showFirstVisitGuide: () => void;
  openGuide: () => void;
}

const GuideContext = createContext<GuideContextValue | null>(null);

export function useGuide() {
  const guide = useContext(GuideContext);
  if (!guide) throw new Error("GuideProvider가 필요해요.");
  return guide;
}

function openMarker(filename: string) {
  return new File(Paths.document, filename);
}

export function GuideProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => initialGuideState(openMarker));
  const showFirstVisitGuide = useCallback(() => {
    setState(current => openGuideFrom(current, "home"));
  }, []);

  function openGuide() {
    setState(current => openGuideFrom(current, "manual"));
  }

  function closeGuide() {
    setState("closed");
    markGuideSeen(openMarker);
  }

  return (
    <GuideContext.Provider value={{ isGuideVisible: state === "open", showFirstVisitGuide, openGuide }}>
      {children}
      {state === "open" && <FirstRecordGuide onClose={closeGuide} />}
    </GuideContext.Provider>
  );
}
