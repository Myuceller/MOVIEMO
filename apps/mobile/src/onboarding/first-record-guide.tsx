import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import {
  AccessibilityInfo, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppearance } from "../appearance";
import { Text } from "../typography";
import { guideSteps, nextGuideIndex, type GuideAction } from "./guide";
import { guideLayout } from "./guide-layout";
import { GuideScene, guideShade } from "./guide-scene";

/* eslint-disable @typescript-eslint/no-require-imports -- Metro 정적 이미지 */
const illustrations = {
  collection: require("../../assets/first-record/clapper.png"),
  poster: require("../../assets/first-record/clapper.png"),
  rating: require("../../assets/first-record/stars.png"),
  save: require("../../assets/first-record/ticket.png"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

export function FirstRecordGuide({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [index, setIndex] = useState(0);
  const step = guideSteps[index];
  const { target, above, tip, tabSpace } = guideLayout(step.id, size.width, size.height);
  const isLast = index === guideSteps.length - 1;

  function advance(action: GuideAction) {
    const next = nextGuideIndex(index, action);
    if (next === null) {
      onClose();
      return;
    }
    setIndex(next);
    if (Platform.OS === "ios") {
      const message = guideSteps[next];
      AccessibilityInfo.announceForAccessibility(t(message.title) + ". " + t(message.description));
    }
  }

  return (
    <Modal animationType="fade" presentationStyle="fullScreen" onRequestClose={() => advance("back")}>
      <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}
        accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Pressable accessible={false} style={styles.backdrop} onPress={() => advance("next")} />
        <View pointerEvents="box-none" style={styles.stage}
          onLayout={({ nativeEvent: { layout } }) => setSize(layout)}>
          {size.height > 0 && (
            <>
              <GuideScene step={step.id} target={target} showTabs={tabSpace > 0} />
              <View style={[styles.bubble, tip]}>
                <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => advance("next")} />
                <View pointerEvents="none" style={[styles.arrow, above ? styles.down : styles.up,
                  { left: target.width / 2 - 8 }]} />
                <Pressable accessible={false} style={styles.bar} onPress={() => advance("next")}>
                  <Image source={illustrations[step.id]} resizeMode="contain" style={styles.art} />
                  <Text style={[styles.progress, styles.fill]} maxFontSizeMultiplier={1.35}
                    accessibilityLabel={t("무비모 사용법 {total}단계 중 {step}단계", { total: guideSteps.length, step: index + 1 })}>
                    {t("첫 기록")}　{index + 1} / {guideSteps.length}
                  </Text>
                  <Pressable accessibilityRole="button" style={styles.control} onPress={() => advance("skip")}>
                    <Text style={styles.link} maxFontSizeMultiplier={1.35}>{t("건너뛰기")}</Text>
                  </Pressable>
                </Pressable>
                <ScrollView key={step.id} bounces={false} style={styles.message}>
                  <Pressable accessible accessibilityLiveRegion="polite" accessibilityRole="button"
                    accessibilityHint={isLast ? t("안내 마치기") : t("다음")} onPress={() => advance("next")}>
                    <Text style={styles.title}>{t(step.title)}</Text>
                    <Text style={styles.body}>{t(step.description)}</Text>
                  </Pressable>
                </ScrollView>
                <Pressable accessible={false} style={styles.bar} onPress={() => advance("next")}>
                  {index === 0 ? (
                    <Text style={[styles.link, styles.fill]} maxFontSizeMultiplier={1.25}>{t("화면을 탭해도 돼요")}</Text>
                  ) : (
                    <Pressable accessibilityRole="button" style={styles.control} onPress={() => advance("back")}>
                      <Text style={styles.link} maxFontSizeMultiplier={1.35}>‹ {t("이전")}</Text>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" style={[styles.control, styles.next]} onPress={() => advance("next")}>
                    <Text style={styles.nextLabel} maxFontSizeMultiplier={1.35}>
                      {isLast ? t("안내 마치기") : t("다음") + " ›"}
                    </Text>
                  </Pressable>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 13, alignItems: "center" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: guideShade },
  stage: { flex: 1, width: "100%", maxWidth: 520 },
  bubble: {
    position: "absolute", width: "100%", backgroundColor: "#202024", paddingHorizontal: 18,
    paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: "#ffffff2e",
    boxShadow: "0 8px 24px #10121b36",
  },
  arrow: { position: "absolute", width: 16, height: 16, borderRadius: 3, backgroundColor: "#202024",
    transform: [{ rotate: "45deg" }] },
  up: { top: -6 },
  down: { bottom: -6 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  fill: { flex: 1 },
  art: { width: 27, height: 24 },
  progress: { color: "#ffcf62", fontSize: 13, fontWeight: "700" },
  link: { color: "#d9d8de", fontSize: 14, fontWeight: "600" },
  message: { flexGrow: 0, flexShrink: 1, marginBottom: 10 },
  title: { color: "white", fontSize: 20, lineHeight: 27, fontWeight: "800", letterSpacing: -0.6 },
  body: { color: "#e0dfe2", fontSize: 15, lineHeight: 22, marginTop: 6 },
  control: { minWidth: 44, minHeight: 44, justifyContent: "center" },
  next: { backgroundColor: "#ffda70", paddingHorizontal: 18, borderRadius: 26 },
  nextLabel: { fontWeight: "700", color: "#1e1c19", fontSize: 14, textAlign: "center" },
});
