import "server-only";
import { getTranslator, type Locale } from "@moviemo/i18n";
import { getListDescription, getListTitle } from "@/lib/list-title";
import { curatedListPath } from "@/lib/list-navigation";
import { publicPageMetadata } from "@/lib/public-metadata";
import { curatedLists, type CuratedList } from "./curated";
import { discoveryDetail } from "./discovery-progress";

// 공개 경로에는 고정 목록만 포함한다. 회원 목록이나 개인별 관람 정보는 조회하지 않는다.
const listsByPath = new Map(curatedLists.map(list => [curatedListPath(list.kind, list.id), list]));

export function findPublicList(kind: CuratedList["kind"], id: string) {
  return listsByPath.get(curatedListPath(kind, id));
}

export function getPublicListDetail(list: CuratedList) {
  return discoveryDetail({ ...list, ownerName: "무비모" }, { ratings: new Map(), savedIds: new Set() });
}

export function publicListMetadata(list: CuratedList, locale: Locale) {
  const t = getTranslator(locale);
  return {
    ...publicPageMetadata({
      locale,
      path: curatedListPath(list.kind, list.id),
      card: "lists",
      title: getListTitle(list, t),
      description: getListDescription(list, locale, t),
    }),
    robots: { index: true, follow: true },
  };
}
