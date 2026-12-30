import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { createThemedStyles, useAppearance } from "./appearance";
import type { AppRoutes } from "./navigation";
import { FeedbackButton } from "./press-feedback";
import { useTabOffset } from "./taste-motion";
import { Text } from "./typography";

export const tabs = [
  { name: "discover", label: defineMessage("발견"), icon: "compass" },
  { name: "diary", label: defineMessage("일지"), icon: "calendar" },
  { name: "collection", label: defineMessage("컬렉션"), icon: "book-open" },
  { name: "themes", label: defineMessage("취향"), icon: "pie-chart" },
  { name: "friends", label: defineMessage("친구"), icon: "users" },
] as const;

export type HomeTab = NonNullable<AppRoutes["Home"]>["tab"];

interface NavigationProps {
  active: HomeTab;
  notifications: number;
  onSelect: (tab: HomeTab) => void;
}

export function FloatingNavigation({ active, notifications, onSelect }: NavigationProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [tabWidth, setTabWidth] = useState(0);
  const activeIndex = tabs.findIndex(tab => tab.name === active);
  const translateX = useTabOffset(Math.max(0, activeIndex), tabWidth);
  const notificationLabel = notifications > 99 ? "99+" : String(notifications);
  const badgeWidth = 16 + 5 * (notificationLabel.length - 1);
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {activeIndex >= 0 && tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[styles.indicator, { width: tabWidth, transform: [{ translateX }] }]}
        />
      )}
      {tabs.map((item, index) => {
        const selected = active === item.name;
        const color = selected ? colors.onAction : colors.muted;
        const hasNotifications = item.name === "friends" && notifications > 0;
        return (
          <FeedbackButton key={item.name} accessibilityRole="tab" accessibilityState={{ selected }}
            accessibilityLabel={hasNotifications ? t("친구, 새 요청 {notifications}개", { notifications }) : t(item.label)}
            onLayout={index === 0 ? event => setTabWidth(event.nativeEvent.layout.width) : undefined}
            style={[styles.tab, selected && !tabWidth && styles.selected]} onPress={() => onSelect(item.name)}>
            <View>
              <Feather name={item.icon} size={20} color={color} />
              {hasNotifications && <View style={[styles.badge, { width: badgeWidth }]}>
                <Text numberOfLines={1} allowFontScaling={false} style={styles.count}>{notificationLabel}</Text>
              </View>}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color }]}>{t(item.label)}</Text>
          </FeedbackButton>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  tabs: {
    position: "absolute", left: 14, right: 14, bottom: 12, flexDirection: "row",
    backgroundColor: colors.card + "f5", borderRadius: 48, padding: 7, boxShadow: "0 8px 28px #00000020",
  },
  tab: { flex: 1, minHeight: 56, borderRadius: 36, justifyContent: "center", alignItems: "center", gap: 3 },
  selected: { backgroundColor: colors.action },
  indicator: {
    position: "absolute", left: 7, top: 7, bottom: 7, borderRadius: 36, backgroundColor: colors.action,
  },
  badge: { position: "absolute", left: 14, top: -6,
    alignItems: "center", backgroundColor: colors.accent, borderRadius: 9 },
  count: { color: "#fff", fontSize: 10, lineHeight: 16, fontWeight: "800" },
  label: { fontSize: 13, fontWeight: "600", lineHeight: 16 },
}));
