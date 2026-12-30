import type { GuideStep } from "./guide";

const gap = 18;
const edge = 8;

// 안전 영역 안에서 강조할 요소와 말풍선이 차지하는 공간을 나눈다.
export function guideLayout(step: GuideStep, width: number, height: number) {
  const above = step === "rating" || step === "save";
  const posterWidth = Math.min((width - 12) / 2, height * 0.24);
  const targetWidth = step === "poster" ? posterWidth : width;
  const targetHeight = step === "poster" ? posterWidth * 1.5 : 66;
  const tabSpace = step === "collection" && height >= 480 ? 92 : 0;
  const reserve = Math.min(245, (height - tabSpace) * 0.58);
  let top: number;
  if (above) {
    const footer = step === "rating" ? 82 : edge;
    top = Math.max(height - targetHeight - footer, reserve + gap);
  } else {
    const preferredTop = height * (step === "poster" ? 0.24 : 0.4);
    top = Math.min(preferredTop, height - targetHeight - gap - reserve - tabSpace);
  }
  top = Math.max(edge, Math.min(top, height - targetHeight - edge));
  const tipOffset = above ? height - top + gap : top + targetHeight + gap;
  return {
    above,
    tabSpace,
    target: { top, width: targetWidth, height: targetHeight },
    tip: {
      top: above ? undefined : tipOffset,
      bottom: above ? tipOffset : undefined,
      maxHeight: Math.max(0, height - tipOffset - edge - tabSpace),
    },
  };
}
