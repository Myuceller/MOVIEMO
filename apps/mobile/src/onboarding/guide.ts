import { defineMessage } from "@moviemo/i18n";

export const guideSteps = [
  {
    id: "collection",
    title: defineMessage("본 영화를 추가해요"),
    description: defineMessage("아래 버튼을 직접 눌러 보세요."),
  },
  {
    id: "poster",
    title: defineMessage("포스터를 눌러 보세요"),
    description: defineMessage("본 영화를 하나 골라 주세요.\n검색은 안내 뒤에 할 수 있어요."),
  },
  {
    id: "rating",
    title: defineMessage("별을 밀어 점수를 정해요"),
    description: defineMessage("별을 톡 누르거나 옆으로 밀면\n0.1점씩 조절할 수 있어요."),
  },
  {
    id: "details",
    title: defineMessage("더 자세하게 기록해 볼까요?"),
    description: defineMessage("음악, 화면, 이야기, 연출 별점은\n취향에 맞는 추천을\n더 세밀하게 만들어요."),
  },
  {
    id: "save",
    title: defineMessage("이 버튼으로 저장해요"),
    description: defineMessage("지금은 연습이라\n기록에 남지 않아요."),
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
