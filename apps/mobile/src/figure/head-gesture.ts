export function headRegion(size: number) {
  const width = size * 0.46;
  const height = size * 0.5;
  return { left: (size - width) / 2, top: size * 0.315 - height / 2, width, height };
}

interface TouchPoint { x: number; y: number }

// 터치 전용 뷰의 가운데가 눈의 위치다. 드래그 중에는 영역 밖 좌표도 계속 받는다.
export function gazeFromTouch(point: TouchPoint, size: number) {
  const region = headRegion(size);
  return {
    x: (point.x - region.width / 2) * 2 / size,
    y: (point.y - region.height / 2) * 2 / size,
  };
}

export function movedBeyondTap(start: TouchPoint, point: TouchPoint) {
  return Math.hypot(point.x - start.x, point.y - start.y) > 8;
}
