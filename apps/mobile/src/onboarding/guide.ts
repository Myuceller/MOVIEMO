import { defineMessage } from "@moviemo/i18n";

export const guideSteps = [
  {
    id: "collection",
    title: defineMessage("본 영화를 추가해요"),
    description: defineMessage("컬렉션에서 영화를 찾아 별점과 감상을 남겨요."),
  },
  {
    id: "poster",
    title: defineMessage("포스터를 눌러 보세요"),
    description: defineMessage("제목으로 검색하거나 목록에서 본 영화를 골라요."),
  },
  {
    id: "rating",
    title: defineMessage("별을 밀어 점수를 정해요"),
    description: defineMessage("별을 톡 누르거나 옆으로 밀면 0.1점씩 조절할 수 있어요."),
  },
  {
    id: "save",
    title: defineMessage("감상은 나중에 써도 돼요"),
    description: defineMessage("실제 기록은 ‘나의 장면으로 저장’을 눌러야 남아요. 이 예시는 저장되지 않아요."),
  },
] as const;

export type GuideStep = typeof guideSteps[number]["id"];
export type GuideAction = "next" | "back" | "skip";
export type GuideState = "pending" | "open" | "closed";

interface GuideMarker {
  readonly exists: boolean;
  create(): void;
}

type OpenMarker = (filename: string) => GuideMarker;

const guideMarker = "moviemo-first-record-guide-seen";
const previousMarkers = ["moviemo-hint-collection-seen", "moviemo-hint-rating-seen", "moviemo-guide-seen"];

export function initialGuideState(openMarker: OpenMarker): GuideState {
  try {
    // 구버전에서 안내를 닫은 기기도 첫 방문으로 처리하지 않는다.
    const seen = [guideMarker, ...previousMarkers].some(filename => openMarker(filename).exists);
    return seen ? "closed" : "pending";
  } catch {
    return "closed";
  }
}

export function openGuideFrom(state: GuideState, source: "home" | "manual"): GuideState {
  if (source === "manual" || state === "pending") return "open";
  return state;
}

export function markGuideSeen(openMarker: OpenMarker) {
  try {
    const marker = openMarker(guideMarker);
    if (!marker.exists) marker.create();
  } catch {
    // 저장 공간이 부족해도 현재 실행 중에는 다시 열지 않는다.
  }
}

export function nextGuideIndex(index: number, action: GuideAction) {
  if (action === "skip") return null;
  const nextIndex = action === "next" ? index + 1 : index - 1;
  if (nextIndex < 0 || nextIndex >= guideSteps.length) return null;
  return nextIndex;
}
