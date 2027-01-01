import { useI18n } from "@moviemo/i18n/client";
import { useEffect } from "react";
import { curatedListPath } from "@/lib/list-navigation";
import { getListDescription, getListTitle } from "@/lib/list-title";
import { homeDescription } from "@/lib/public-metadata";
import { siteUrl } from "@/lib/site-url";
import type { DiscoveryListDetail } from "@/types/list-discovery";

// 같은 탭에서 pushState로 이동하면 Next가 새 문서의 메타데이터를 받지 않는다.
function updatePageInfo(path: string, title: string, description: string) {
  document.title = title;
  const url = siteUrl + path;
  const robots = path === "/app" ? "noindex, follow" : "index, follow";
  document.querySelector('meta[name="robots"]')?.setAttribute("content", robots);
  document.querySelector('meta[property="og:url"]')?.setAttribute("content", url);
  for (const tag of document.querySelectorAll('meta[property="og:title"], meta[name="twitter:title"]')) {
    tag.setAttribute("content", title);
  }
  for (const tag of document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]')) {
    tag.setAttribute("content", description);
  }
  document.querySelector('link[rel="canonical"]')?.setAttribute("href", url);
}

export function usePublicListMetadata(list: DiscoveryListDetail | null) {
  const { locale, t } = useI18n();
  useEffect(() => {
    if (!list || list.kind === "member") return;
    const path = curatedListPath(list.kind, list.id);
    if (location.pathname !== path) return;

    // /app에서 진입한 경우에만 임시 대표 주소를 추가한다.
    const link = document.querySelector('link[rel="canonical"]') ? null : document.createElement("link");
    if (link) {
      link.rel = "canonical";
      document.head.append(link);
    }
    updatePageInfo(path, `${getListTitle(list, t)} | ${t("무비모")}`, getListDescription(list, locale, t));
    return () => {
      link?.remove();
      if (location.pathname === "/app") {
        updatePageInfo("/app", `${t("둘러보기")} | ${t("무비모")}`, t(homeDescription));
      }
    };
  }, [list, locale, t]);
}
