import "server-only";
import { isRegionCode, resolveRegion } from "@moviemo/i18n/region";
import { ApiError } from "@/server/http/errors";

export function getRequestRegion(request?: Request): string {
  // 지역 인자가 없는 기존 앱은 지금까지의 한국 시청처와 가격 형식을 유지한다.
  if (!request) return "KR";
  const regions = new URL(request.url).searchParams.getAll("region");
  if (regions.length === 0) return "KR";
  const [region] = regions;
  if (regions.length > 1 || (region !== "auto" && !isRegionCode(region))) {
    throw new ApiError(400, "INVALID_REGION", "Invalid region.");
  }
  return resolveRegion(region, request.headers.get("x-vercel-ip-country"));
}
