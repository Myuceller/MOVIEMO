import type { ApiErrorResponse } from "@/types/api";
import type { CrewRole, CrewWorks } from "@/types/recommendation";

export async function fetchCrewWorks(movieId: string, roles: CrewRole[], signal: AbortSignal): Promise<CrewWorks[]> {
  const params = new URLSearchParams({ roles: roles.join(",") });
  const response = await fetch(`/api/movies/${encodeURIComponent(movieId)}/crew-works?${params}`, { signal });
  if (!response.ok) {
    const body: ApiErrorResponse = await response.json();
    throw new Error(body.error?.message || "추천 영화를 불러오지 못했습니다.");
  }
  const body: { data: CrewWorks[] } = await response.json();
  return body.data;
}
