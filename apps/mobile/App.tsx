import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator, type NativeStackScreenProps } from "@react-navigation/native-stack";
import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import { Platform, StyleSheet, Text } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { MovieDetailPage } from "./src/movie-detail/movie-detail-page";
import { FilmsPage } from "./src/movie-search";
import { APP_HOME_PATH, publicPath, readServerOrigin, resolveLink } from "./src/navigation";
import { PublicLayout } from "./src/public-layout";
import { Workspace } from "./src/workspace";

const localHost = Platform.OS === "android" ? "10.0.2.2" : "localhost";
const developmentHost = __DEV__ ? Constants.expoConfig?.hostUri || localHost : undefined;
const serverOrigin = readServerOrigin(process.env.EXPO_PUBLIC_API_URL, developmentHost);
type Pages = { Page: { path: string } };
const Stack = createNativeStackNavigator<Pages>();

function Page({ route, navigation }: NativeStackScreenProps<Pages, "Page">) {
  const { path } = route.params;
  const movieId = path.match(/^\/movies\/(\d+)/)?.[1];
  const isFilms = path.split("?")[0] === "/films";

  function navigate(destination: string) {
    if (destination === APP_HOME_PATH) {
      if (navigation.canGoBack()) {
        navigation.popToTop();
      } else {
        // 첫 WebView 안에서 로그인 화면 등으로 이동한 뒤 홈 로고를 누른 경우.
        navigation.replace("Page", { path: APP_HOME_PATH });
      }
    } else if (destination !== path) {
      navigation.push("Page", { path: destination });
    }
  }

  function returnToFilms() {
    const { routes, index } = navigation.getState();
    if (routes[index - 1]?.params?.path.split("?")[0] === "/films") {
      navigation.goBack();
    } else {
      navigation.replace("Page", { path: "/films" });
    }
  }

  if (!serverOrigin) {
    return <Text style={styles.error}>EXPO_PUBLIC_API_URL에 올바른 웹 서버 주소를 입력해 주세요.</Text>;
  }
  const destination = resolveLink(path, serverOrigin);
  if (destination.type !== "internal") {
    return <Text style={styles.error}>이 주소를 열 수 없어요.</Text>;
  }

  if (!publicPath(destination.url)) {
    return (
      <Workspace
        url={destination.url.href}
        origin={serverOrigin}
        onExit={navigation.canGoBack() ? navigation.goBack : undefined}
        onNavigate={navigate}
      />
    );
  }

  return (
    <PublicLayout onNavigate={navigate}>
      {isFilms && <FilmsPage baseUrl={serverOrigin} path={path} onNavigate={navigate} />}
      {movieId && (
        <MovieDetailPage
          baseUrl={serverOrigin}
          movieId={movieId}
          onNavigate={navigate}
          onBackToFilms={returnToFilms}
        />
      )}
    </PublicLayout>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.screen}>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: styles.screen }}>
            <Stack.Screen name="Page" component={Page} initialParams={{ path: APP_HOME_PATH }} />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fafafa" },
  error: { margin: 24, fontSize: 16, lineHeight: 26, color: "#65656c" },
});
