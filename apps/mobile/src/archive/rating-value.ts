import { getTranslator } from "@moviemo/i18n";

export function roundRating(value: number) {
  return Math.round(Math.min(5, Math.max(0, value)) * 10) / 10;
}

export function parseRatingInput(input: string) {
  // 소수점 키가 쉼표인 키보드도 허용한다. 지우는 중인 빈 문자열은 0점이 아니다.
  const normalized = input.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  return roundRating(Number(normalized));
}

export function ratingCaption(value: number | null, t = getTranslator("ko")) {
  if (value === null) return t("아직 별점을 남기지 않았어요");
  if (value === 0) return t("나와는 맞지 않았어요");
  if (value < 2) return t("아쉬움이 남아요");
  if (value < 3) return t("괜찮았어요");
  if (value < 4) return t("좋았어요");
  if (value < 5) return t("오래 기억하고 싶어요");
  return t("나의 인생 영화");
}
