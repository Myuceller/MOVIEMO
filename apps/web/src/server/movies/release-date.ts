import "server-only";
import { z } from "zod";
import { tmdbRequest } from "@/server/tmdb/client";

const releaseDatesSchema = z.object({
  results: z.array(z.object({
    iso_3166_1: z.string(),
    release_dates: z.array(z.object({ type: z.number(), release_date: z.string().nullish() })),
  })),
});

type ReleaseDates = z.infer<typeof releaseDatesSchema>;

function calendarDate(timestamp: string | null | undefined) {
  const day = timestamp?.split("T")[0];
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  return day;
}

export function findTheatricalReleaseDate(data: ReleaseDates, region: string) {
  // 영화제 상영과 디지털 출시는 제외하고, 일반 개봉(3)이 없을 때 한정 개봉(2)을 쓴다.
  const country = data.results.find(entry => entry.iso_3166_1 === region);
  if (!country) return null;
  for (const type of [3, 2]) {
    const dates = country.release_dates
      .filter(release => release.type === type)
      .map(release => calendarDate(release.release_date))
      .filter(date => date !== null);
    if (dates.length) return dates.sort()[0];
  }
  return null;
}

export async function getTheatricalReleaseDate(movieId: number, region: string) {
  try {
    const data = await tmdbRequest(`movie/${movieId}/release_dates`, releaseDatesSchema, {
      revalidate: 86_400,
    });
    return findTheatricalReleaseDate(data, region);
  } catch {
    // 조회 실패(undefined)와 확인된 개봉일 없음(null)을 구분한다. 시청처 정보는 계속 표시한다.
    return undefined;
  }
}
