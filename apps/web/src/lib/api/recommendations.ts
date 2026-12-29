import type { ApiErrorResponse } from "@/types/api";
import { getTranslator } from "@moviemo/i18n";
import { getClientLocale } from "@moviemo/i18n/store";
import type { CrewRole, CrewWorks } from "@moviemo/types";

export async function fetchCrewWorks(movieId: string, roles: CrewRole[], signal: AbortSignal): Promise<CrewWorks[]> {
  const params = new URLSearchParams({ roles: roles.join(",") });
  const language = getClientLocale();
  if (language === "en") {
    params.set("language", language);
  }
  const response = await fetch(`/api/movies/${encodeURIComponent(movieId)}/crew-works?${params}`, { signal });
  if (!response.ok) {
    const body: ApiErrorResponse = await response.json();
    const t = getTranslator(language);
    throw new Error(body.error?.message || t("추천 영화를 불러오지 못했습니다."));
  }
  const body: { data: CrewWorks[] } = await response.json();
  return body.data;
}
