import { isLoaded, useFonts } from "expo-font";
import type { ComponentProps } from "react";
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  type StyleProp,
  type TextStyle,
} from "react-native";

// 정적 글꼴의 PostScript 이름과 Expo 등록 이름을 양쪽 OS에서 일치시킨다.
/* eslint-disable @typescript-eslint/no-require-imports -- Metro 번들에 포함할 정적 글꼴 */
const fonts = {
  "MoviemoSans-Regular": require("../assets/fonts/MoviemoSans-Regular.ttf"),
  "MoviemoSans-SemiBold": require("../assets/fonts/MoviemoSans-SemiBold.ttf"),
  "MoviemoSans-Bold": require("../assets/fonts/MoviemoSans-Bold.ttf"),
  "MoviemoSans-ExtraBold": require("../assets/fonts/MoviemoSans-ExtraBold.ttf"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

export function useAppFonts() {
  const [loaded, error] = useFonts(fonts);
  return loaded || Boolean(error);
}

function fontFace(weight: TextStyle["fontWeight"]) {
  if (weight === "bold" || Number(weight) === 700) return "MoviemoSans-Bold";
  if (Number(weight) >= 800) return "MoviemoSans-ExtraBold";
  if (Number(weight) >= 500) return "MoviemoSans-SemiBold";
  return "MoviemoSans-Regular";
}

export function appFont(weight: TextStyle["fontWeight"]) {
  const fontFamily = fontFace(weight);
  // 별도 굵기를 다시 지정하면 Android에서 시스템 글꼴로 대체될 수 있다.
  if (isLoaded(fontFamily)) return { fontFamily, fontWeight: "normal" as const };
  return { fontWeight: weight };
}

function textStyle(style: StyleProp<TextStyle>) {
  const flattened = StyleSheet.flatten(style);
  if (flattened?.fontFamily) return style;
  return [style, appFont(flattened?.fontWeight)];
}

export function Text({ style, ...props }: ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={textStyle(style)} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={textStyle(style)} />;
}
