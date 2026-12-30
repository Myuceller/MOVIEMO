import { getTranslator } from "@moviemo/i18n";
import type { SocialProfile, SocialTasteSummary } from "@moviemo/types";

/** 숨긴 항목은 생략하되 공개한 평가와 리뷰가 0개인 경우는 표시한다. */
export function describeSharedCounts(
  profile: Pick<SocialProfile, "ratedCount" | "reviewCount" | "shareRatings" | "shareReviews">,
  t = getTranslator("ko"),
) {
  const ratedCount = profile.shareRatings === false ? null : profile.ratedCount;
  const reviewCount = profile.shareReviews === false ? null : profile.reviewCount;
  if (ratedCount != null && reviewCount != null) {
    return t("평가 {rated}편 · 감상 {reviews}개", { rated: ratedCount, reviews: reviewCount });
  }
  if (ratedCount != null) return t("평가 {count}편", { count: ratedCount });
  if (reviewCount != null) return t("리뷰 {count}개", { count: reviewCount });
  return t("관람 사실만 공개");
}

interface ProfileTaste {
  profile: Pick<SocialProfile, "canViewCollection">;
  // 취향 요약을 지원하기 전의 서버는 이 필드를 보내지 않는다.
  taste?: SocialTasteSummary | null;
}

export function getProfileTasteFacts({ profile, taste }: ProfileTaste, t = getTranslator("ko")) {
  const facts: { label: string; value: string }[] = [];
  if (!profile.canViewCollection || !taste) {
    return facts;
  }

  if (taste.favouriteGenres.length > 0) {
    facts.push({ label: t("가장 많이 본 장르"), value: taste.favouriteGenres.map(genre => t(genre)).join(" · ") });
  }
  if (taste.averageRating !== null) {
    facts.push({ label: t("평균 별점"), value: t("{rating}점", { rating: taste.averageRating.toFixed(1) }) });
  }
  if (taste.topRated) {
    const { title, rating } = taste.topRated;
    facts.push({
      label: t("가장 높게 준 영화"),
      value: t("{title} · {rating}점", { title, rating: rating.toFixed(1) }),
    });
  }
  if (taste.sharedCount !== null) {
    facts.push({ label: t("나와 같이 본 영화"), value: t("{count}편", { count: taste.sharedCount }) });
  }
  return facts;
}
