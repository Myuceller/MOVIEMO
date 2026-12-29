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
