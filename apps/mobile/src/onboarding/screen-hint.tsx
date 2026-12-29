import { type ReactNode } from "react";
import Feather from "@expo/vector-icons/Feather";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import type { HintName } from "./hints";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro 정적 폰트와 손그림 */
const noteFont = { MoviemoNote: require("../../assets/first-record/MoviemoNote-Regular.ttf") };
const underline = require("../../assets/first-record/underline.png");
const arrow = require("../../assets/first-record/arrow.png");
const ring = require("../../assets/first-record/ring.png");

const hints = {
  collection: {
    title: "내 컬렉션에 ",
    accent: "쏙!",
    description: "본 영화를 찾아 포스터를 누르고\n기록을 저장하면 여기에 모여요.",
    closeLabel: "컬렉션 안내 닫기",
    illustration: require("../../assets/first-record/clapper.png"),
  },
  rating: {
    title: "이 영화, ",
    accent: "몇 점?",
    description: "별을 누르거나 옆으로 밀어 보세요.\n손을 떼면 점수를 확인할 수 있어요.",
    closeLabel: "별점 안내 닫기",
    illustration: require("../../assets/first-record/stars.png"),
  },
  save: {
    title: "저장을 ",
    accent: "눌러 주세요!",
    closeLabel: "저장 안내 닫기",
    illustration: require("../../assets/first-record/ticket.png"),
  },
};
/* eslint-enable @typescript-eslint/no-require-imports */

type ScreenHintProps = ({ name: HintName } | { name: "save"; rating: number }) & {
  onClose: () => void;
  children: ReactNode;
}

// 기록 편집창은 이미 전체 화면 모달이다. 그 안에서도 같은 안내를 쓸 수 있게 배경과 동작만 그린다.
export function ScreenHint(props: ScreenHintProps) {
  const { name, onClose, children } = props;
  const [fontLoaded] = useFonts(noteFont);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const availableHeight = height - insets.top - insets.bottom;
  const compact = availableHeight < 690;
  const short = availableHeight < 490;
  const noteStyle = fontLoaded ? styles.handwriting : styles.fallback;
  const hint = hints[name];
  const isSaveStep = name === "save";
  const description = props.name === "save"
    ? `별점 ${props.rating.toFixed(1)}점이 컬렉션에 남아요.\n감상도 쓰려면 안내를 닫아 주세요.`
    : hints[props.name].description;
  const arrowHeight = Math.min(140, Math.max(36, availableHeight * 0.24 - 55));
  const bottomSpace = isSaveStep ? 10 : Math.min(119, Math.max(22, availableHeight - 570));

  return (
    <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.overlay}>
      {name === "collection" && <StatusBar style="light" />}
      <SafeAreaView edges={name === "collection" ? undefined : []}
        style={[styles.content, { paddingBottom: bottomSpace }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={hint.closeLabel} onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Text style={styles.closeText}>닫기</Text>
          <Feather name="x" size={19} color="white" />
        </Pressable>
        <View key={name} accessible accessibilityLiveRegion="polite" style={styles.note}>
          {!compact && <Image accessible={false} source={hint.illustration} style={styles.illustration} />}
          {!short && (
            <View style={styles.title}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.15}
                style={[styles.titleText, { fontSize: Math.min(51, width * 0.125) }, noteStyle]}>
                {hint.title}<Text style={styles.accent}>{hint.accent}</Text>
              </Text>
              <Image accessible={false} source={underline} resizeMode="stretch" style={[styles.underline, isSaveStep && styles.saveUnderline]} />
            </View>
          )}
          <Text style={[styles.description, { fontSize: Math.min(31, width * 0.077) }, noteStyle]}
            maxFontSizeMultiplier={1.15}>
            {description}
          </Text>
        </View>
        <Image source={arrow} accessible={false} resizeMode="contain" style={[styles.arrow, { height: arrowHeight }]} />
        <View style={isSaveStep ? styles.footerTarget : styles.target}>
          {children}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image accessible={false} source={ring} resizeMode="stretch" style={isSaveStep ? styles.footerRing : styles.ring} />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(3,3,6,0.88)" },
  content: { flex: 1, alignItems: "center", paddingTop: 14 },
  close: {
    minHeight: 44, alignSelf: "flex-end", flexDirection: "row", gap: 5, marginRight: 16,
    alignItems: "center", paddingHorizontal: 19, borderRadius: 24, borderWidth: 1,
    borderColor: "#ffffff40", backgroundColor: "#202023",
  },
  closeText: { fontSize: 16, color: "#ffffff", fontWeight: "600" },
  pressed: { opacity: 0.6 },
  note: { flex: 1, alignItems: "center", justifyContent: "flex-end", transform: [{ rotate: "-4deg" }] },
  handwriting: { fontFamily: "MoviemoNote", includeFontPadding: false },
  fallback: { fontSize: 18, fontWeight: "600" },
  illustration: { width: 136, height: 98, marginBottom: 20 },
  title: { marginBottom: 24 },
  titleText: { color: "#fffaf0", textAlign: "center" },
  accent: { color: "#ffda60" },
  underline: { position: "absolute", right: 0, bottom: -5, width: "42%", height: 12 },
  saveUnderline: { width: "61%" },
  description: { lineHeight: 37, color: "#fffaf0", textAlign: "center" },
  arrow: { width: 124, marginTop: 16, marginBottom: 28, marginLeft: 58 },
  target: { width: "80%", maxWidth: 370, backgroundColor: "#fffaf0", borderRadius: 36 },
  footerTarget: { alignSelf: "stretch", marginHorizontal: 18 },
  footerRing: { position: "absolute", top: -10, bottom: -10, left: -15, right: -15, width: undefined, height: undefined },
  ring: { position: "absolute", top: "-38%", left: "-8%", width: "116%", height: "175%" },
});
