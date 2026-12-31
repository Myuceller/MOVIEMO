import { defineMessage } from "@moviemo/i18n";
import { guideSteps, type GuideStep } from "./guide";

// 기본 안내 뒤에 골라 보는 기능. 배열 순서가 "순서대로 모두 둘러보기" 순서다.
export const features = [
  {
    id: "discover",
    tab: "discover",
    icon: "compass",
    label: defineMessage("발견"),
    title: defineMessage("발견에서 영화를 만나요"),
    description: defineMessage("내 기록을 한눈에 보고,\n아래에서는 영화제와\n시상식 리스트를 둘러봐요."),
  },
  {
    id: "diary",
    tab: "diary",
    icon: "calendar",
    label: defineMessage("일지"),
    title: defineMessage("달력에 영화가 쌓여요"),
    description: defineMessage("본 날짜에 포스터가 붙어요.\n이미지로 저장해\n공유할 수도 있어요."),
  },
  {
    id: "themes",
    tab: "themes",
    icon: "pie-chart",
    label: defineMessage("취향"),
    title: defineMessage("취향에 맞춰 골라드려요"),
    description: defineMessage("기록이 쌓이면\n좋아할 만한 영화를\n추천해 드려요."),
  },
  {
    id: "lists",
    tab: "collection",
    icon: "book-open",
    label: defineMessage("영화 리스트"),
    title: defineMessage("나만의 리스트를 만들어요"),
    description: defineMessage("좋아하는 영화를\n주제별로 모을 수 있어요."),
  },
  {
    id: "tier",
    tab: "collection",
    icon: "sliders",
    label: defineMessage("티어표"),
    title: defineMessage("티어표를 만들어요"),
    description: defineMessage("본 영화를 끌어 놓아\n나만의 순위를 정할 수 있어요."),
  },
  {
    id: "friends",
    tab: "friends",
    icon: "users",
    label: defineMessage("친구"),
    title: defineMessage("친구와 함께 즐겨요"),
    description: defineMessage("친구의 기록을 구경하고,\n그룹에서 볼 영화를\n투표해요."),
  },
  {
    id: "print",
    tab: "print",
    icon: "printer",
    label: defineMessage("프린트"),
    title: defineMessage("취향을 한 장에 담아요"),
    description: defineMessage("별점순이나 티어별로 골라\n영화 포스터로 뽑아 보세요."),
  },
] as const;

export type FeatureId = typeof features[number]["id"];
export type TourStepId = GuideStep | FeatureId;

export type TourPhase =
  | { kind: "basic"; index: number }
  | { kind: "ask" }
  | { kind: "menu" }
  | { kind: "feature"; id: FeatureId; isSequential: boolean };

export const firstPhase: TourPhase = { kind: "basic", index: 0 };

export function currentStepOf(phase: TourPhase): TourStepId | null {
  if (phase.kind === "basic") return guideSteps[phase.index].id;
  return phase.kind === "feature" ? phase.id : null;
}

export function findFeature(id: TourStepId) {
  return features.find(feature => feature.id === id);
}

// 안내 하나를 마친 다음 화면. null이면 안내를 끝낸다.
export function nextPhase(phase: TourPhase): TourPhase | null {
  if (phase.kind === "basic") {
    const index = phase.index + 1;
    return index < guideSteps.length ? { kind: "basic", index } : { kind: "ask" };
  }
  if (phase.kind !== "feature") return { kind: "menu" };
  if (!phase.isSequential) return { kind: "menu" };
  const next = features[features.findIndex(feature => feature.id === phase.id) + 1];
  return next ? { kind: "feature", id: next.id, isSequential: true } : null;
}
