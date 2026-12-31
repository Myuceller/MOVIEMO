import { useI18n } from "@moviemo/i18n/client";
import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createThemedStyles } from "../appearance";
import { Text } from "../typography";

const noticeDurationMs = 6500;

export function FirstRecordNotice({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const message = t("첫 기록을 저장했어요. 앱을 지우거나 기기를 바꾸기 전에 내 프로필에서 계정을 연결해 주세요.");

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message);
    const timer = setTimeout(onDismiss, noticeDurationMs);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <View pointerEvents="none" style={[styles.position, { bottom: insets.bottom + 94 }]}>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  position: { position: "absolute", left: 18, right: 18, alignItems: "center" },
  message: {
    maxWidth: 420, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 16, overflow: "hidden",
    backgroundColor: colors.action, color: colors.onAction, fontSize: 14, lineHeight: 21, fontWeight: "600",
  },
}));
