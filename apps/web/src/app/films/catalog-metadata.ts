import { getTranslator, type Locale } from "@moviemo/i18n";
import { publicPageMetadata, shareMetadata } from "@/lib/public-metadata";

export function catalogPath(page: number, query = "") {
  const params = new URLSearchParams();
  if (query) params.set("query", query);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/films?${params}` : "/films";
}

export function catalogMetadata(locale: Locale, { query, page }: { query: string; page: number }) {
  const t = getTranslator(locale);
  if (query) {
    // 검색어는 화면과 페이지 이동 링크에만 사용한다.
    const title = t("영화 검색");
    const description = t("영화 제목으로 작품을 찾고 줄거리와 개봉 연도, 장르를 확인하세요.");
    return {
      title,
      description,
      robots: { index: false, follow: true },
      ...shareMetadata({ locale, card: "films", title: `${title} | ${t("무비모")}`, description }),
    };
  }

  const pageLabel = page > 1 ? t(" · {page}페이지", { page }) : "";
  return publicPageMetadata({
    locale,
    card: "films",
    title: t("인기 영화 둘러보기 · 영화 검색{pageLabel}", { pageLabel }),
    description: t("인기 영화를 포스터로 둘러보거나 영화 제목으로 검색하세요. 줄거리와 감독, 장르를 확인하고 본 영화에 별점과 감상을 남겨보세요."),
    path: catalogPath(page),
  });
}
