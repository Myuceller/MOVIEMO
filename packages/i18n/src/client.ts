"use client";

import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from "react";
import { getTranslator, type Locale } from "./index";
import { getClientLocale, getClientRegion, subscribeLocale } from "./store";

export { getClientLocale, setClientLocale, getClientRegion, setClientRegion } from "./store";

// 서버 요청마다 다른 초기 언어를 사용하고, 앱과 브라우저에서만 변경을 구독한다.
interface LocaleSettings {
  locale: Locale;
  region: string;
}

const InitialLocale = createContext<LocaleSettings>({ locale: "ko", region: "KR" });

export function LocaleProvider({ locale, region, children }: LocaleSettings & { children: ReactNode }) {
  return createElement(InitialLocale.Provider, { value: { locale, region } }, children);
}

export function useI18n() {
  const initial = useContext(InitialLocale);
  const locale = useSyncExternalStore(subscribeLocale, getClientLocale, () => initial.locale);
  const region = useSyncExternalStore(subscribeLocale, getClientRegion, () => initial.region);
  return { locale, region: region ?? initial.region, t: getTranslator(locale) };
}
