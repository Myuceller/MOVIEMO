import { resolveLocale, type Locale } from "@moviemo/i18n";

export type LanguagePreference = Locale | "system";

export function readLanguagePreference(read: () => string | null): LanguagePreference {
  try {
    const preference = read();
    if (preference === "ko" || preference === "en") return preference;
  } catch {
    // 기기가 잠겨 있어도 언어를 선택하고 앱을 사용할 수 있다.
  }
  return "system";
}

export function getAppLocale(preference: LanguagePreference, deviceLocale: string) {
  return resolveLocale(preference, [deviceLocale]);
}

export function formatMonth(month: string, locale: Locale, includeYear = false, style: "short" | "long" = "long") {
  const date = new Date(month + "-01T00:00:00Z");
  return new Intl.DateTimeFormat(locale, {
    year: includeYear ? "numeric" : undefined,
    month: style,
    timeZone: "UTC",
  }).format(date);
}
