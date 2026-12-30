import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { DeviceStorageNotice } from "../workspace-header";
import { createThemedStyles, useAppearance } from "../appearance";

export function ArchiveHeading({ label, title, emphasis, description, children }: {
  label: string;
  title: string;
  emphasis: string;
  description: string;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const { isDark } = useAppearance();
  return (
    <View style={styles.heading}>
      <View style={styles.storageNotice}><DeviceStorageNotice /></View>
      <Text style={styles.label} numberOfLines={1}>{label}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {title} <Text style={{ color: isDark ? "#b5b5bf" : "#787878" }}>{emphasis}</Text>
      </Text>
      <Text style={styles.description}>{description}</Text>
      {children}
    </View>
  );
}

export function ArchiveEmpty({ title, description }: { title: string; description: string }) {
  const styles = useStyles();
  return (
    <View style={styles.empty}>
      <Text style={styles.plus} accessible={false}>＋</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  heading: { marginBottom: 26 },
  storageNotice: { marginHorizontal: -17, marginBottom: 30 },
  label: { color: colors.muted, fontWeight: "600", fontSize: 13, lineHeight: 20, letterSpacing: 1 },
  title: { marginTop: 12, fontSize: 28, lineHeight: 34, color: colors.text, fontWeight: "700", letterSpacing: -1.5 },
  description: { marginTop: 14, color: colors.secondary, fontSize: 16, lineHeight: 24, fontWeight: "500", letterSpacing: -0.4 },
  empty: {
    borderWidth: 1, borderStyle: "dashed", borderColor: colors.border, alignItems: "center",
    justifyContent: "center", paddingHorizontal: 16, minHeight: 204, paddingVertical: 30, gap: 14,
  },
  plus: { fontSize: 34, color: colors.muted, fontWeight: "300" },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: colors.text, letterSpacing: -0.5, textAlign: "center" },
  emptyDescription: { color: colors.muted, fontSize: 14, textAlign: "center" },
}));
