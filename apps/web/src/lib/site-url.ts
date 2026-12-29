export const productionSiteUrl = "https://moviemo.app";
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || productionSiteUrl;

const legacyProductionOrigins = new Set([
  "https://moviemo-app.vercel.app",
  "https://scenelog-nine.vercel.app",
]);

export function getShareOrigin(currentOrigin: string): string {
  // 예전 주소로 들어와도 공유 링크는 대표 주소로 보낸다. 로컬과 미리보기는 같은 서버를 유지한다.
  return legacyProductionOrigins.has(currentOrigin) ? productionSiteUrl : currentOrigin;
}
