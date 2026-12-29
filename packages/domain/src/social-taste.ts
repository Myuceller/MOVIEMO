import { getTranslator } from "@moviemo/i18n";
import type { SocialProfile, SocialTasteSummary } from "@moviemo/types";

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
