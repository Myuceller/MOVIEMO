import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { createThemedStyles } from "../appearance";

export function ArchiveHeading({ title, description, children }: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {description && <Text style={styles.description}>{description}</Text>}
      {children}
    </View>
  );
}

export function ArchiveEmpty({ title, description, onPress }: {
  title: string;
  description: string;
  onPress?: () => void;
}) {
  const styles = useStyles();
  const content = (
    <>
      <Text style={styles.plus} accessible={false}>＋</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
    </>
  );
  if (!onPress) return <View style={styles.empty}>{content}</View>;
  return (
    <FeedbackButton accessibilityRole="button" onPress={onPress} style={styles.empty}>
      {content}
    </FeedbackButton>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  heading: { marginBottom: 26 },
  title: { fontSize: 28, lineHeight: 34, color: colors.text, fontWeight: "700", letterSpacing: -1.5 },
  description: { marginTop: 14, color: colors.secondary, fontSize: 16, lineHeight: 24, fontWeight: "500", letterSpacing: -0.4 },
  empty: {
    borderWidth: 1, borderStyle: "dashed", borderColor: colors.border, alignItems: "center",
    justifyContent: "center", paddingHorizontal: 16, minHeight: 204, paddingVertical: 30, gap: 14,
  },
  plus: { fontSize: 34, color: colors.muted, fontWeight: "300" },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: colors.text, letterSpacing: -0.5, textAlign: "center" },
  emptyDescription: { color: colors.muted, fontSize: 14, textAlign: "center" },
}));
