// 정면을 캡처한 두 WebP에서 glass-figure.js의 glassesAt()이 가리키는 좌표와 머리 지름(px).
const portraitPoster = { width: 800, height: 800, glassesCenterY: 261.7, headDiameter: 368.9 };
const widePoster = { width: 1440, height: 720, glassesCenterY: 257.9, headDiameter: 272.1 };

export interface FigureHeadArea {
  centerX: number;
  centerY: number;
  glassesCenterY: number;
  diameter: number;
}

/** 무대 크기에서 포스터와 3D 장면의 머리 위치(px)를 계산한다. 말풍선 배치와 탭 판정이 함께 쓴다. */
export function getFigureHeadArea({ width, height }: { width: number; height: number }): FigureHeadArea {
  // 포스터를 고르는 컨테이너 쿼리와 동일하게, center / cover로 잘린 부분을 반영한다.
  const poster = width / height > 21 / 20 ? widePoster : portraitPoster;
  const scale = Math.max(width / poster.width, height / poster.height);
  const croppedTop = (poster.height * scale - height) / 2;
  const glassesCenterY = poster.glassesCenterY * scale - croppedTop;
  const diameter = poster.headDiameter * scale;
  return { centerX: width / 2, centerY: glassesCenterY - 0.12 * diameter, glassesCenterY, diameter };
}

export function getFigurePosterHit(
  bounds: { width: number; height: number },
  x: number,
  y: number,
): "glasses" | "head" | null {
  if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) return null;

  const head = getFigureHeadArea(bounds);
  const offsetX = x - head.centerX;

  // 3D 장면처럼 안경과 머리가 겹치면 안경을 먼저 판정한다.
  if (Math.abs(offsetX) < 0.31 * head.diameter && Math.abs(y - head.glassesCenterY) < 0.13 * head.diameter) {
    return "glasses";
  }
  return Math.hypot(offsetX, y - head.centerY) < head.diameter / 2 ? "head" : null;
}
