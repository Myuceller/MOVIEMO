import type { MetadataRoute } from "next";
import awardLists from "@/data/film-lists/awards.json";
import directorLists from "@/data/film-lists/directors.json";
import { siteUrl } from "@/lib/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  // 고정 공개 목록만 사용해 빌드 시 회원 데이터나 외부 영화 API를 조회하지 않는다.
  const movieIds = new Set<string>();
  for (const list of [...awardLists, ...directorLists]) {
    for (const { movieId } of list.items) {
      if (/^[1-9]\d*$/.test(movieId) && Number(movieId) <= 2_147_483_647) {
        movieIds.add(movieId);
      }
    }
  }

  const paths = ["/", "/films", "/community", ...Array.from(movieIds, id => `/movies/${id}`)];
  return paths.map(path => ({ url: `${siteUrl}${path}` }));
}
