"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";

export const RecordHint = dynamic(() => import("./record-hint"));

type GuideStep = "start" | "search" | "results" | "record";
type GuideScreen = { enabled: boolean; picker: boolean; hasRecordDialog: boolean };

function nextGuideStep(step: GuideStep | null, screen: GuideScreen): GuideStep | null {
  if (!step || !screen.enabled) return null;
  if (step === "start") {
    if (screen.hasRecordDialog) return null;
    return screen.picker ? "search" : "start";
  }
  if (screen.picker) return step;
  // 영화 정보를 가져오는 동안에도 같은 기록 창이다. 취소하거나 조회에 실패하면 끝낸다.
  return screen.hasRecordDialog ? "record" : null;
}

export function useRecordGuide(screen: GuideScreen) {
  const [step, setStep] = useState<GuideStep | null>(() => {
    if (!screen.enabled || typeof window === "undefined") return null;
    const query = new URLSearchParams(window.location.search);
    return query.get("guide") === "record" && !query.has("movie") ? "start" : null;
  });

  useEffect(() => {
    // 새로고침이나 기록 창에서 뒤로 가기로 안내가 다시 실행되지 않게 한다.
    const url = new URL(window.location.href);
    if (url.searchParams.get("guide") !== "record") return;
    url.searchParams.delete("guide");
    history.replaceState(history.state, "", url);
  }, []);

  const nextStep = nextGuideStep(step, screen);
  if (step !== nextStep) setStep(nextStep);
  const dismiss = useCallback(() => setStep(null), []);
  const showResults = useCallback(() => setStep("results"), []);
  return { step: nextStep, dismiss, showResults };
}
