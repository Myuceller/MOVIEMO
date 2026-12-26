import type { PropsWithChildren } from "react";
import { useFonts } from "expo-font";
import { ActivityIndicator, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export function MovieLayout({ children }: PropsWithChildren) {
  const [fontsLoaded, fontError] = useFonts({
    /* eslint-disable @typescript-eslint/no-require-imports -- Metro 정적 글꼴 자산 */
    "SceneLog-Regular": require("../assets/fonts/SceneLog-Regular.ttf"),
    "SceneLog-Bold": require("../assets/fonts/SceneLog-Bold.ttf"),
    "SceneLog-ExtraBold": require("../assets/fonts/SceneLog-ExtraBold.ttf"),
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  if (!fontsLoaded && !fontError) return <ActivityIndicator color="#ff4b21" style={styles.loader} />;
  return (
    <SafeAreaView style={styles.loader} edges={["left", "right", "bottom"]}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {children}
        <Text style={styles.notice}>
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loader: { flex: 1 },
  notice: { margin: 24, fontSize: 11, lineHeight: 17, color: "#666" },
});
