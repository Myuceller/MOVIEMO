import { defineMessage, getTranslator, type Locale } from "@moviemo/i18n";
import type { Metadata } from "next";
import { siteUrl } from "./site-url";

export const homeTitle = defineMessage("무비모 Moviemo · 영화 기록과 나만의 영화 다이어리");
export const homeDescription = defineMessage(
  "본 영화에 0.1점 단위로 별점을 매기고, 다시 볼 때마다 달라진 감상을 남겨보세요. 관람일을 포스터 달력으로 돌아보고 나만의 영화 리스트를 만들 수 있어요.",
);

const cardDescriptions = {
  community: defineMessage("무비모 — 같은 영화, 다른 감상. 빨간 안경을 쓴 캐릭터와 별 다섯 개"),
  films: defineMessage("무비모에서 다음에 볼 영화 찾기"),
  lists: defineMessage("무비모 영화 리스트"),
  "tier-lists": defineMessage("무비모 영화 티어표"),
};

type ShareOptions = {
  locale: Locale;
  title: string;
  description: string;
  path?: string;
  card?: keyof typeof cardDescriptions;
  image?: { url: string; alt: string };
};

// Next replaces nested metadata at each route. Always provide both previews together.
export function shareMetadata({ locale, title, description, path, card = "community", image }: ShareOptions) {
  const t = getTranslator(locale);
  const suffix = locale === "en" ? "-en" : "";
  const preview = image ?? {
    url: `${siteUrl}/share/${card}${suffix}.jpg`,
    alt: t(cardDescriptions[card]),
  };
  return {
    openGraph: {
      type: "website",
      locale: locale === "en" ? "en_US" : "ko_KR",
      siteName: t("무비모"),
      url: path ? `${siteUrl}${path}` : undefined,
      title,
      description,
      images: [{ ...preview, type: "image/jpeg", width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image", title, description, images: [preview] },
  } satisfies Metadata;
}

export function brandMetadata(locale: Locale, path?: "/" | "/app") {
  const t = getTranslator(locale);
  return shareMetadata({
    locale,
    path,
    title: t("무비모 — 같은 영화, 다른 감상."),
    description: t("좋아한 영화를 별점과 감상으로 기록하고, 포스터 달력과 나만의 컬렉션으로 모아보세요."),
  });
}

type PublicPage = ShareOptions & { path: string; shareTitle?: string };

export function publicPageMetadata({ shareTitle, ...page }: PublicPage) {
  const { title, description, path, locale } = page;
  const t = getTranslator(locale);
  return {
    title,
    description,
    alternates: { canonical: `${siteUrl}${path}` },
    ...shareMetadata({ ...page, title: `${shareTitle ?? title} | ${t("무비모")}` }),
  } satisfies Metadata;
}

type SharedList = {
  locale: Locale;
  kind: "lists" | "tier-lists";
  id: string;
  publicTitle: string | null;
};

export function sharedListMetadata({ locale, kind, id, publicTitle }: SharedList) {
  const t = getTranslator(locale);
  const title = kind === "lists" ? t("영화 리스트") : t("영화 티어리스트");
  const description = kind === "lists"
    ? t("무비모에서 공유한 영화 리스트를 확인해 보세요.")
    : t("무비모에서 공유한 영화 티어표를 확인해 보세요.");

  return {
    title,
    description,
    robots: { index: false, follow: false },
    ...shareMetadata({
      locale,
      card: kind,
      title: `${publicTitle || title} | ${t("무비모")}`,
      description,
      path: publicTitle ? `/${kind}/${encodeURIComponent(id)}` : undefined,
    }),
  } satisfies Metadata;
}

export function serializeJsonLd(value: object): string {
  // 영화 제목이나 줄거리의 HTML이 script 태그를 닫지 못하도록 한다.
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
