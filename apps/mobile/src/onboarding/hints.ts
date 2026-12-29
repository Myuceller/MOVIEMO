import type { Translator } from "@moviemo/i18n";
import type { AppRoutes } from "../navigation";
import { markGuideSeen, shouldShowGuide, type GuideMarker } from "./guide";

const markerFiles = {
  collection: "moviemo-hint-collection-seen",
  rating: "moviemo-hint-rating-seen",
};

export type HintName = keyof typeof markerFiles;
type OpenMarker = (filename: string) => GuideMarker;

// 계정이 바뀌어도 이 기기에서 이미 읽은 안내는 다시 띄우지 않는다.
export function readPendingHints(openMarker: OpenMarker) {
  return {
    collection: shouldShowGuide(() => openMarker(markerFiles.collection)),
    rating: shouldShowGuide(() => openMarker(markerFiles.rating)),
  };
}

export function markHintSeen(name: HintName, openMarker: OpenMarker) {
  markGuideSeen(() => openMarker(markerFiles[name]));
}

export function isFullCollection(route: AppRoutes["Home"]) {
  return route?.tab === "collection" && route.collectionFilter !== "reviews";
}

export type ScreenHintStep = { name: HintName } | { name: "save"; rating: number };

// 손그림 밑줄이 놓이는 문구는 별도로 강조한다.
export function getScreenHint(step: ScreenHintStep, t: Translator) {
  if (step.name === "save") {
    return {
      title: t("저장을"),
      accent: t("눌러 주세요!"),
      description: t("별점 {score}점이 컬렉션에 남아요.\n감상도 쓰려면 안내를 닫아 주세요.", {
        score: step.rating.toFixed(1),
      }),
      closeLabel: t("저장 안내 닫기"),
    };
  }
  if (step.name === "rating") {
    return {
      title: t("이 영화,"),
      accent: t("몇 점?"),
      description: t("별을 누르거나 옆으로 밀어 보세요.\n손을 떼면 점수를 확인할 수 있어요."),
      closeLabel: t("별점 안내 닫기"),
    };
  }
  return {
    title: t("내 컬렉션에"),
    accent: t("쏙!"),
    description: t("본 영화를 찾아 포스터를 누르고\n기록을 저장하면 여기에 모여요."),
    closeLabel: t("컬렉션 안내 닫기"),
  };
}
