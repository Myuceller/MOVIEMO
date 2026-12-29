import { defineMessage, getTranslator, type Locale } from "@moviemo/i18n";
import type { Metadata } from "next";
import { siteUrl } from "./site-url";

export const homeTitle = defineMessage("무비모 Moviemo · 영화 기록과 나만의 영화 다이어리");
export const homeDescription = defineMessage(
  "본 영화에 0.1점 단위로 별점을 매기고, 다시 볼 때마다 달라진 감상을 남겨보세요. 관람일을 포스터 달력으로 돌아보고 나만의 영화 리스트를 만들 수 있어요.",
);

const defaultShareImage = {
  url: `${siteUrl}/images/moviemo-share.png`,
  alt: defineMessage("무비모 · 영화가 끝나도, 장면은 남으니까. 노을과 밤하늘이 그려진 영화표 두 장"),
  width: 1200,
  height: 630,
};

type PublicPage = {
  locale?: Locale;
  title: string;
  description: string;
  path: string;
  image?: { url: string; alt: string };
};

export function publicPageMetadata({ title, description, path, image, locale = "ko" }: PublicPage) {
  const t = getTranslator(locale);
  const siteName = t("무비모");
  const canonical = `${siteUrl}${path}`;
  const shareTitle = path === "/" ? title : `${title} | ${siteName}`;
  const images = [image ?? { ...defaultShareImage, alt: t(defaultShareImage.alt) }];

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      locale: locale === "en" ? "en_US" : "ko_KR",
      siteName,
      url: canonical,
      title: shareTitle,
      description,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description,
      images,
    },
  } satisfies Metadata;
}

export function serializeJsonLd(value: object): string {
  // 영화 제목이나 줄거리의 HTML이 script 태그를 닫지 못하도록 한다.
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
