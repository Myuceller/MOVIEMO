export interface GuideRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const gap = 14;

// 강조 영역이 화면 아래쪽이면 설명을 위에, 위쪽이면 아래에 놓는다.
export function guideLayout(target: GuideRect, height: number) {
  const above = target.y + target.height / 2 > height / 2;
  return {
    above,
    message: above
      ? { bottom: height - target.y + gap }
      : { top: target.y + target.height + gap },
  };
}

export function isSameRect(first: GuideRect | null, second: GuideRect) {
  if (!first) return false;
  return (["x", "y", "width", "height"] as const).every(key => Math.abs(first[key] - second[key]) < 1);
}
