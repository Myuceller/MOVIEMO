import { defineMessage } from "@moviemo/i18n";

export const guideSteps = [
  {
    id: "search",
    title: defineMessage("최근에 본 영화가 있나요?"),
    description: defineMessage("‘＋ 영화 기록하기’를 눌러 영화를 찾아보세요.\n포스터를 누르면 바로 별점과 감상을 남길 수 있어요."),
  },
  {
    id: "rate",
    title: defineMessage("별점으로 취향을 찾아요"),
    description: defineMessage("관람일과 별점을 저장하면 ‘일지’에 남아요.\n{count}편에 별점을 매긴 뒤 ‘취향’을 열어 보세요."),
  },
  {
    id: "backup",
    title: defineMessage("가입 전에도 친구와 함께해요"),
    description: defineMessage("게스트로 영화를 기록하고 친구와 그룹 투표를 할 수 있어요.\n앱을 지우거나 휴대폰을 바꾸기 전에 ‘계정 연결’을 눌러 기록과 친구를 이어 가세요."),
  },
] as const;

export type GuideAction = "next" | "back" | "skip";

export interface GuideMarker {
  readonly exists: boolean;
  create(): void;
}

export function shouldShowGuide(openMarker: () => GuideMarker) {
  try {
    return !openMarker().exists;
  } catch {
    // 기기가 잠겨 있어도 앱을 시작할 수 있고, 사용법은 설정에서 다시 열 수 있다.
    return false;
  }
}

export function markGuideSeen(openMarker: () => GuideMarker) {
  try {
    const marker = openMarker();
    if (!marker.exists) marker.create();
  } catch {
    // 저장 공간이 부족해도 사용법을 닫고 계속 쓸 수 있어야 한다.
  }
}

export function nextGuideIndex(index: number, action: GuideAction) {
  if (action === "skip") return null;
  const nextIndex = action === "next" ? index + 1 : index - 1;
  if (nextIndex < 0 || nextIndex >= guideSteps.length) return null;
  return nextIndex;
}
