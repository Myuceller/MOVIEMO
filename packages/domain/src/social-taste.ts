import type { SocialProfile, SocialTasteSummary } from "@moviemo/types";

interface ProfileTaste {
  profile: Pick<SocialProfile, "canViewCollection">;
  // 취향 요약을 지원하기 전의 서버는 이 필드를 보내지 않는다.
  taste?: SocialTasteSummary | null;
}

export function getProfileTasteFacts({ profile, taste }: ProfileTaste) {
  const facts: { label: string; value: string }[] = [];
  if (!profile.canViewCollection || !taste) {
    return facts;
  }

  if (taste.favouriteGenres.length > 0) {
    facts.push({ label: "가장 많이 본 장르", value: taste.favouriteGenres.join(" · ") });
  }
  if (taste.averageRating !== null) {
    facts.push({ label: "평균 별점", value: taste.averageRating.toFixed(1) + "점" });
  }
  if (taste.topRated) {
    const { title, rating } = taste.topRated;
    facts.push({ label: "가장 높게 준 영화", value: title + " · " + rating.toFixed(1) + "점" });
  }
  if (taste.sharedCount !== null) {
    facts.push({ label: "나와 같이 본 영화", value: taste.sharedCount + "편" });
  }
  return facts;
}
