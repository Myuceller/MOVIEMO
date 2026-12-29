import { isLocale, type Locale } from "./index";

const listeners = new Set<() => void>();
let nativeLocale: Locale = "ko";
let nativeRegion: string | undefined;

export function getClientRegion() {
  if (typeof document !== "undefined" && document.documentElement?.dataset) {
    return document.documentElement.dataset.region;
  }
  return nativeRegion;
}

export function setClientRegion(region: string) {
  if (getClientRegion() === region) return;
  if (typeof document !== "undefined" && document.documentElement?.dataset) {
    document.documentElement.dataset.region = region;
  } else {
    nativeRegion = region;
  }
  for (const listener of listeners) listener();
}

export function getClientLocale(): Locale {
  const language = typeof document !== "undefined" ? document.documentElement?.lang : undefined;
  return isLocale(language) ? language : nativeLocale;
}

export function setClientLocale(locale: Locale) {
  if (getClientLocale() === locale) return;
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = locale;
  } else {
    nativeLocale = locale;
  }
  for (const listener of listeners) listener();
}

export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
