import type { PropsWithChildren } from "react";
import { useFonts } from "expo-font";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { APP_HOME_PATH } from "./navigation";

type PublicHeaderProps = {
  onNavigate: (path: string) => void;
};

export function PublicLayout({ children, onNavigate }: PropsWithChildren<PublicHeaderProps>) {
  const [fontsLoaded, fontError] = useFonts({
    /* eslint-disable @typescript-eslint/no-require-imports -- Metro 정적 글꼴 자산 */
    "SceneLog-Regular": require("../assets/fonts/SceneLog-Regular.ttf"),
    "SceneLog-Bold": require("../assets/fonts/SceneLog-Bold.ttf"),
    "SceneLog-ExtraBold": require("../assets/fonts/SceneLog-ExtraBold.ttf"),
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  if (!fontsLoaded && !fontError) {
    return <ActivityIndicator color="#ff4b21" style={styles.loader} />;
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <PublicHeader onNavigate={onNavigate} />
      {children}
      <PublicFooter />
    </ScrollView>
  );
}

function PublicHeader({ onNavigate }: PublicHeaderProps) {
  const { width } = useWindowDimensions();
  const isWide = width > 760;
  const linkStyle = [styles.linkText, isWide && styles.wideLinkText];
  const menuLinkStyle = [styles.menuLink, isWide && styles.wideMenuLink];

  return (
    <View style={[styles.header, isWide && styles.wideHeader]}>
      <Pressable
        accessibilityLabel="SceneLog 홈"
        accessibilityRole="link"
        style={styles.logo}
        onPress={() => onNavigate(APP_HOME_PATH)}
      >
        <Text style={[styles.mark, isWide && styles.wideLogo]}>▦</Text>
        <Text style={[styles.wordmark, isWide && styles.wideLogo]}>SceneLog</Text>
        <Text style={styles.registered}>®</Text>
      </Pressable>
      <View style={styles.menu}>
        <Pressable
          accessibilityRole="link"
          style={menuLinkStyle}
          onPress={() => onNavigate("/films")}
        >
          <Text style={linkStyle}>영화</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          style={menuLinkStyle}
          onPress={() => onNavigate("/community")}
        >
          <Text style={linkStyle}>공개 기록</Text>
        </Pressable>
        {isWide && (
          <Pressable
            accessibilityRole="link"
            style={menuLinkStyle}
            onPress={() => onNavigate(APP_HOME_PATH)}
          >
            <Text style={linkStyle}>둘러보기</Text>
          </Pressable>
        )}
      </View>
      <Pressable
        accessibilityLabel="내 계정"
        accessibilityRole="link"
        style={styles.login}
        onPress={() => onNavigate("/login")}
      >
        <Text style={linkStyle}>내 계정 ↗</Text>
      </Pressable>
    </View>
  );
}

function PublicFooter() {
  const { width } = useWindowDimensions();
  return (
    <View style={[styles.footer, width > 760 && styles.wideFooter, width > 1000 && styles.largeFooter]}>
      <Text style={styles.footerLogo}>SceneLog®</Text>
      <Text style={styles.tagline}>COLLECT SCENES. KEEP YOUR POINT OF VIEW.</Text>
      <Text style={styles.notice}>
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomColor: "#e7e7e4",
    borderBottomWidth: 1,
  },
  wideHeader: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 1280,
    paddingHorizontal: 40,
    paddingVertical: 18,
  },
  logo: { flexDirection: "row", alignItems: "center", minHeight: 46 },
  mark: { fontSize: 22, color: "#ff4b21", marginRight: 4 },
  wordmark: {
    fontFamily: "SceneLog-ExtraBold",
    fontSize: 22,
    letterSpacing: -1,
    color: "#161616",
  },
  wideLogo: { fontSize: 25 },
  registered: {
    fontFamily: "SceneLog-ExtraBold",
    fontSize: 10,
    color: "#161616",
    transform: [{ translateY: -6 }],
  },
  menu: { flexDirection: "row", flexWrap: "wrap" },
  menuLink: { minHeight: 46, paddingHorizontal: 7.5, justifyContent: "center" },
  wideMenuLink: { paddingHorizontal: 14 },
  login: { minHeight: 46, justifyContent: "center" },
  linkText: { fontFamily: "SceneLog-Bold", fontSize: 12, color: "#161616" },
  wideLinkText: { fontSize: 14 },
  footer: { margin: 24, paddingVertical: 40, borderTopWidth: 1, borderTopColor: "#ddd" },
  wideFooter: { marginHorizontal: 32, marginTop: 40, marginBottom: 0 },
  largeFooter: { marginHorizontal: 0, width: "100%", maxWidth: 1200, alignSelf: "center" },
  footerLogo: { fontFamily: "SceneLog-Bold", fontSize: 24, letterSpacing: -1, color: "#161616" },
  tagline: {
    marginVertical: 10,
    fontFamily: "SceneLog-Regular",
    fontSize: 10,
    color: "#666",
    letterSpacing: 1,
  },
  notice: { fontFamily: "SceneLog-Regular", fontSize: 11, color: "#666" },
});
