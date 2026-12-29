import { getTranslator, type Locale } from "@moviemo/i18n";
import type { Period } from "@/lib/tier-view";

const englishMonth = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });

export function formatMonth(month: number, locale: Locale) {
  if (locale === "ko") return String(month);
  return englishMonth.format(new Date(Date.UTC(2000, month - 1, 1)));
}

export function formatPeriod(period: Period, locale: Locale) {
  const t = getTranslator(locale);
  if (period.mode === "all") return t("전체");
  if (period.mode === "year") return t("{year}년", { year: period.year });
  return t("{year}년 {month}월", { year: period.year, month: formatMonth(period.month, locale) });
}
