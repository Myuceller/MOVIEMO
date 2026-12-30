import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "../typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { File, Paths } from "expo-file-system";
import Ionicons from "@expo/vector-icons/Ionicons";
import { guideSteps, nextGuideIndex, type GuideAction } from "./guide";
import { markHintSeen, readPendingHints, type HintName } from "./hints";
import { MIN_RATED } from "@moviemo/domain/taste-insights";
import { LanguagePicker } from "../language";
import { GuideTicket } from "./ticket";

interface GuideContextValue {
  isGuideVisible: boolean;
  pendingHints: ReturnType<typeof readPendingHints>;
  dismissHint: (name: HintName) => void;
  openGuide: () => void;
}

const GuideContext = createContext<GuideContextValue | null>(null);

export function useGuide() {
  const guide = useContext(GuideContext);
  if (!guide) throw new Error("GuideProvider가 필요해요.");
  return guide;
}

function openMarker(filename: string) {
  return new File(Paths.document, filename);
}

export function GuideProvider({ children }: { children: ReactNode }) {
  const [isGuideVisible, setGuideVisible] = useState(false);
  const [pendingHints, setPendingHints] = useState(() => readPendingHints(openMarker));

  function dismissHint(name: HintName) {
    setPendingHints(current => ({ ...current, [name]: false }));
    markHintSeen(name, openMarker);
  }

  return (
    <GuideContext.Provider value={{ pendingHints, dismissHint, isGuideVisible, openGuide: () => setGuideVisible(true) }}>
      {children}
      {isGuideVisible && <GuideSheet onClose={() => setGuideVisible(false)} />}
    </GuideContext.Provider>
  );
}

function GuideSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [stepIndex, setStepIndex] = useState(0);
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const step = guideSteps[stepIndex];
  const isLastStep = stepIndex === guideSteps.length - 1;
  const showArt = height >= 540 && fontScale <= 1.6;

  function handleAction(action: GuideAction) {
    const nextIndex = nextGuideIndex(stepIndex, action);
    if (nextIndex === null) {
      onClose();
      return;
    }
    setStepIndex(nextIndex);
    if (Platform.OS === "ios") {
      const nextStep = guideSteps[nextIndex];
      AccessibilityInfo.announceForAccessibility(t(nextStep.title) + ". " + t(nextStep.description, { count: MIN_RATED }));
    }
  }

  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => handleAction("back")}
    >
      <View style={[styles.overlay, { paddingTop: insets.top + 8 }]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}
        >
          <View style={styles.header}>
            <Text
              style={styles.eyebrow}
              accessibilityLabel={t("무비모 사용법 {total}단계 중 {step}단계", { total: guideSteps.length, step: stepIndex + 1 })}
            >
              {t("무비모 사용법")}　{stepIndex + 1} / {guideSteps.length}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => handleAction("skip")}
              style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
            >
              <Text style={styles.skipText}>{isLastStep ? t("닫기") : t("건너뛰기")}</Text>
            </Pressable>
          </View>
          <ScrollView key={step.id} bounces={false} style={styles.scroller}>
            {stepIndex === 0 && <LanguagePicker />}
            {showArt && <GuideTicket scene={step.id} />}
            <View accessible accessibilityLiveRegion="polite" style={styles.message}>
              <Text accessibilityRole="header" style={styles.title}>{t(step.title)}</Text>
              <Text style={styles.description}>{t(step.description, { count: MIN_RATED })}</Text>
            </View>
          </ScrollView>
          <View style={styles.buttons}>
            {stepIndex > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("이전")}
                onPress={() => handleAction("back")}
                style={({ pressed }) => [styles.previous, pressed && styles.pressed]}
              >
                <Ionicons name="arrow-back" size={22} color={colors.text} />
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => handleAction("next")}
              style={({ pressed }) => [styles.next, pressed && styles.pressed]}
            >
              <Text style={styles.nextText}>{isLastStep ? t("시작하기") : t("다음")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  overlay: {
    flex: 1, justifyContent: "flex-end", alignItems: "center",
    backgroundColor: "rgba(16, 14, 18, 0.36)",
  },
  sheet: {
    width: "100%", maxWidth: 500, maxHeight: "100%", backgroundColor: colors.card,
    borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 8,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  eyebrow: { flexShrink: 1, fontSize: 13, fontWeight: "800", color: colors.accent },
  skip: { minHeight: 48, justifyContent: "center", paddingLeft: 6 },
  skipText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  scroller: { flexGrow: 0, flexShrink: 1 },
  message: { marginTop: 18, marginBottom: 10, gap: 9 },
  title: { color: colors.text, fontSize: 23, letterSpacing: -0.8, fontWeight: "800" },
  description: { color: colors.secondary, fontSize: 16, lineHeight: 24, letterSpacing: -0.3 },
  buttons: { marginTop: 10, flexDirection: "row", gap: 10 },
  previous: {
    width: 54, minHeight: 54, borderRadius: 27, alignItems: "center",
    justifyContent: "center", backgroundColor: colors.subtle,
  },
  next: {
    flex: 1, minHeight: 54, paddingVertical: 11, borderRadius: 27, alignItems: "center",
    justifyContent: "center", backgroundColor: colors.action,
  },
  nextText: { color: "white", fontSize: 17, fontWeight: "700" },
  pressed: { opacity: 0.65 },
}));
