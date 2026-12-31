import Feather from "@expo/vector-icons/Feather";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect } from "react";
import { BackHandler, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createThemedStyles, useAppearance } from "../appearance";
import { FeedbackButton } from "../press-feedback";
import { Text } from "../typography";
import { features, type FeatureId } from "./tour";

interface GuideMenuProps {
  isAsking: boolean;
  visited: readonly FeatureId[];
  onMenu: () => void;
  onSelect: (id: FeatureId) => void;
  onSelectAll: () => void;
  onClose: () => void;
}

// 기본 안내를 마친 뒤 더 볼지 묻고, 볼 기능을 고르는 화면.
export function GuideMenu({ isAsking, visited, onMenu, onSelect, onSelectAll, onClose }: GuideMenuProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  return (
    <SafeAreaView style={styles.backdrop}>
      <View style={styles.card} accessibilityViewIsModal>
        <Text style={styles.title}>{isAsking ? t("다른 기능도 둘러볼까요?") : t("무엇을 둘러볼까요?")}</Text>
        {isAsking ? (
          <Text style={styles.lead}>{t("기본 안내를 마쳤어요.")}</Text>
        ) : (
          <ScrollView style={styles.list} bounces={false}>
            {features.map(feature => (
              <FeedbackButton key={feature.id} accessibilityRole="button" style={styles.row}
                onPress={() => onSelect(feature.id)}>
                <Feather name={feature.icon} size={20} color={colors.text} />
                <Text style={styles.label}>{t(feature.label)}</Text>
                {visited.includes(feature.id) && <Text style={styles.done}>{t("봤어요")}</Text>}
                <Feather name="chevron-right" size={18} color={colors.muted} />
              </FeedbackButton>
            ))}
          </ScrollView>
        )}
        <FeedbackButton accessibilityRole="button" style={styles.primary} onPress={isAsking ? onMenu : onSelectAll}>
          <Text style={styles.primaryLabel}>{isAsking ? t("더 둘러보기") : t("순서대로 모두 둘러보기")}</Text>
        </FeedbackButton>
        <FeedbackButton accessibilityRole="button" style={styles.secondary} onPress={onClose}>
          <Text style={styles.secondaryLabel}>{t("마치기")}</Text>
        </FeedbackButton>
      </View>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, justifyContent: "center", alignItems: "center", padding: 22,
    backgroundColor: "rgba(12,12,16,0.85)" },
  card: { width: "100%", maxWidth: 420, maxHeight: "100%", borderRadius: 24, padding: 20,
    gap: 12, backgroundColor: colors.background },
  title: { color: colors.text, fontSize: 22, lineHeight: 30, fontWeight: "800", textAlign: "center" },
  lead: { color: colors.secondary, fontSize: 16, lineHeight: 24, textAlign: "center", marginBottom: 8 },
  list: { flexGrow: 0, flexShrink: 1 },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  label: { flex: 1, color: colors.text, fontSize: 17, fontWeight: "600" },
  done: { color: colors.accentText, fontSize: 13, fontWeight: "700" },
  primary: { minHeight: 52, borderRadius: 28, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.action },
  primaryLabel: { color: colors.onAction, fontSize: 16, fontWeight: "700" },
  secondary: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  secondaryLabel: { color: colors.secondary, fontSize: 16, fontWeight: "600" },
}));
