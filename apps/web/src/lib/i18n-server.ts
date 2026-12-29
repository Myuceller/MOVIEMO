import "server-only";
import { isRegionCode, regionCookieName, resolveRegion } from "@moviemo/i18n/region";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import {
  getTranslator,
  localeCookieName,
  parseAcceptedLanguages,
  resolveLocale,
} from "@moviemo/i18n";

export const getServerI18n = cache(async () => {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const preference = cookieStore.get(localeCookieName)?.value;
  const languages = parseAcceptedLanguages(requestHeaders.get("accept-language"));
  const locale = resolveLocale(preference, languages);
  const country = cookieStore.get(regionCookieName)?.value;
  const regionPreference = isRegionCode(country) ? country : "auto";
  const detectedRegion = resolveRegion(null, requestHeaders.get("x-vercel-ip-country"));
  const region = resolveRegion(regionPreference, detectedRegion);
  return { locale, region, detectedRegion, regionPreference, t: getTranslator(locale) };
});
