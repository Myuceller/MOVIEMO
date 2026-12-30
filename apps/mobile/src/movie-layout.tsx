import { createThemedStyles } from "./appearance";
import type { PropsWithChildren } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Text } from "./typography";
import { SafeAreaView } from "react-native-safe-area-context";

export function MovieLayout({ children }: PropsWithChildren) {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.page} edges={["left", "right", "bottom"]}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {children}
        <Text style={styles.notice}>
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  notice: { margin: 24, fontSize: 11, lineHeight: 17, color: colors.muted },
}));
