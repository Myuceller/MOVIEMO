"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentProps } from "react";
import { LocaleProvider as SharedLocaleProvider } from "@moviemo/i18n/client";

// 영어 첫 방문에만 Next가 HTML에서 사전 청크를 먼저 요청한다.
const EnglishLocaleProvider = dynamic(() =>
  import("@moviemo/i18n/english").then(() => SharedLocaleProvider),
);

export function LocaleProvider(props: ComponentProps<typeof SharedLocaleProvider>) {
  // 전환 시에는 언어 선택 버튼이 사전을 준비한다. 기존 하위 화면 상태는 유지한다.
  const [initialLocale] = useState(props.locale);
  const Provider = initialLocale === "en" ? EnglishLocaleProvider : SharedLocaleProvider;
  return <Provider {...props} />;
}
