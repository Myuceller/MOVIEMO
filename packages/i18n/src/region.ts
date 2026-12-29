import countries from "./countries.json";
import type { Locale } from "./index";

export const regionCookieName = "moviemo-region";

// ISO 3166-1 alpha-2. 서버, Chrome, Hermes가 서로 다른 국가명과 정렬 기준을 쓰지 않게
// Node 22의 Intl.DisplayNames에서 추출한 한국어와 영어 이름을 함께 배포한다.
const countryNames: Readonly<Record<string, Record<Locale, string>>> = countries;

export function isRegionCode(code: unknown): code is string {
  return typeof code === "string" && Object.hasOwn(countryNames, code);
}

export function resolveRegion(preference: unknown, detectedCountry: unknown) {
  if (isRegionCode(preference)) return preference;
  return isRegionCode(detectedCountry) ? detectedCountry : "KR";
}

export function getRegionName(region: string, locale: Locale): string {
  return isRegionCode(region) ? countryNames[region][locale] : region;
}

export function getRegionOptions(locale: Locale) {
  return Object.keys(countryNames)
    .map(code => ({ code, label: countryNames[code][locale] }))
    .sort((left, right) => {
      if (left.label === right.label) return 0;
      return left.label < right.label ? -1 : 1;
    });
}

export function formatReleaseDate(date: string, locale: Locale) {
  // 개봉일은 현지 달력 날짜이므로 사용자 기기의 시간대에 따라 바뀌면 안 된다.
  return new Intl.DateTimeFormat(locale, {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}
