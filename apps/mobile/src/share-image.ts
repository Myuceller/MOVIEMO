import { getTranslator } from "@moviemo/i18n";
import { getClientLocale } from "@moviemo/i18n/store";
import type { ComponentRef, RefObject } from "react";
import type { View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { isAvailableAsync, shareAsync } from "expo-sharing";

export async function shareImage(
  view: RefObject<ComponentRef<typeof View> | null>,
  options: { useRenderInContext?: boolean } = {},
) {
  const t = getTranslator(getClientLocale());
  if (!view.current || !await isAvailableAsync()) {
    throw new Error(t("이 기기에서 이미지를 공유할 수 없어요."));
  }
  const uri = await captureRef(view.current, { format: "png", result: "tmpfile", ...options });
  await shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: t("무비모 이미지 공유") });
}
