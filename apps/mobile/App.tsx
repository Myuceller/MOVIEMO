import { StatusBar } from "expo-status-bar";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { MovieSearch } from "./src/movie-search";

const apiBaseUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.brand}>
            <View style={styles.logo}>
              <View style={styles.dot} />
              <View style={styles.dot} />
              <View style={styles.dot} />
              <View style={styles.dot} />
            </View>
            <Text style={styles.wordmark}>SceneLog</Text>
          </View>
          <Text style={styles.eyebrow}>FIND YOUR NEXT SCENE</Text>
          <Text accessibilityRole="header" style={styles.title}>
            다음 장면을{"\n"}골라볼까요<Text style={styles.accent}>?</Text>
          </Text>
          {apiBaseUrl ? (
            <MovieSearch baseUrl={apiBaseUrl} />
          ) : (
            <Text style={styles.notice}>
              영화 검색 서버 주소가 설정되지 않았어요.{"\n"}
              apps/mobile/.env.local 파일에 EXPO_PUBLIC_API_URL을 설정하고 앱을 다시 열어 주세요.
            </Text>
          )}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fafafa" },
  content: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingHorizontal: 22,
    paddingBottom: 36,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#ddddda",
  },
  logo: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 3,
    width: 25,
    padding: 5,
    backgroundColor: "#ff4b21",
    borderRadius: 3,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#fff" },
  wordmark: { color: "#161616", fontSize: 24, fontWeight: "900", letterSpacing: -1 },
  eyebrow: { marginTop: 36, color: "#65656c", fontSize: 11, fontWeight: "700", letterSpacing: 2 },
  title: {
    marginTop: 12,
    marginBottom: 26,
    color: "#161616",
    fontSize: 38,
    fontWeight: "800",
    letterSpacing: -1.5,
  },
  accent: { color: "#ff4b21" },
  notice: { color: "#65656c", fontSize: 16, lineHeight: 26 },
});
