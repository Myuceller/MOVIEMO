import { NavigationContainer, useNavigationContainerRef } from "@react-navigation/native";
import { createNativeStackNavigator, type NativeStackScreenProps } from "@react-navigation/native-stack";
import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import { Platform, StyleSheet, Text } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ArchiveProvider, useArchive } from "./src/archive";
import { AuthProvider, useAuth } from "./src/auth";
import { MovieDetailPage } from "./src/movie-detail/movie-detail-page";
import { FilmsPage } from "./src/movie-search";
import { readServerOrigin, type AppRoutes } from "./src/navigation";
import { MovieLayout } from "./src/movie-layout";
import { FriendsScreen, GroupScreen, MemberProfileScreen, ProfileScreen } from "./src/social";
import { SocialRefreshProvider } from "./src/social/requests";
import { MainTabs } from "./src/main-tabs";
import { ListsScreen } from "./src/lists";
import { PrintScreen } from "./src/print-screen";
import { GuideProvider } from "./src/onboarding";

const localHost = Platform.OS === "android" ? "10.0.2.2" : "localhost";
const developmentHost = __DEV__ ? Constants.expoConfig?.hostUri || localHost : undefined;
const serverOrigin = readServerOrigin(
  process.env.EXPO_PUBLIC_API_URL, developmentHost, process.env.EXPO_PUBLIC_BUILD_CHANNEL,
);
const Stack = createNativeStackNavigator<AppRoutes>();
type AccountScreenProps =
  | NativeStackScreenProps<AppRoutes, "Profile">
  | NativeStackScreenProps<AppRoutes, "Community">
  | NativeStackScreenProps<AppRoutes, "MemberProfile">
  | NativeStackScreenProps<AppRoutes, "Group">;

function MovieScreen({ route }: NativeStackScreenProps<AppRoutes, "Movie">) {
  const { origin, openMovie } = useArchive();
  return (
    <MovieLayout>
      <MovieDetailPage
        movieId={route.params.id}
        baseUrl={origin}
        onRecord={openMovie}
      />
    </MovieLayout>
  );
}

function MoviesScreen({ route, navigation }: NativeStackScreenProps<AppRoutes, "Movies">) {
  const { origin } = useArchive();
  const { page, query } = route.params;
  return (
    <MovieLayout key={JSON.stringify([query, page])}>
      <FilmsPage
        baseUrl={origin}
        query={query}
        page={page}
        onSearch={nextQuery => navigation.setParams({ query: nextQuery, page: 1 })}
        onPage={nextPage => navigation.setParams({ page: nextPage })}
        onDetails={id => navigation.push("Movie", { id })}
      />
    </MovieLayout>
  );
}

function AccountScreen({ route, navigation }: AccountScreenProps) {
  const { origin } = useArchive();
  const props = {
    origin,
    onMovie: (id: string) => navigation.push("Movie", { id }),
    onOpenList: (id: string) => navigation.push("Lists", { kind: "lists", id }),
    onOpenTier: (id: string) => navigation.push("Lists", { kind: "tier-lists", id }),
  };
  if (route.name === "Profile") {
    return <ProfileScreen {...props} />;
  }
  if (route.name === "MemberProfile") {
    return <MemberProfileScreen {...props} profileId={route.params.id} />;
  }
  if (route.name === "Group") {
    return <GroupScreen {...props} groupId={route.params.id} onLeave={navigation.goBack} />;
  }
  return <FriendsScreen {...props} initialTab="public" />;
}

function NativeApp({ origin }: { origin: string }) {
  const navigation = useNavigationContainerRef<AppRoutes>();
  const { session } = useAuth();
  return (
    <ArchiveProvider origin={origin} onDetails={movie => {
      if (navigation.isReady()) navigation.navigate("Movie", { id: movie.id });
    }}>
      <NavigationContainer ref={navigation}>
        <Stack.Navigator screenOptions={{
          headerTintColor: "#161616",
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          contentStyle: styles.screen,
        }}>
          <Stack.Screen name="Home" component={MainTabs} options={{ headerShown: false }} />
          <Stack.Screen name="Movies" component={MoviesScreen} options={{ title: "영화 검색" }} />
          <Stack.Screen name="Movie" component={MovieScreen} options={{ title: "영화 상세" }} />
          <Stack.Screen name="Community" component={AccountScreen} options={{ title: "공개 기록" }} />
          <Stack.Screen name="MemberProfile" component={AccountScreen} options={{ title: "회원 프로필" }} />
          <Stack.Screen name="Group" component={AccountScreen} options={{ title: "그룹" }} />
          <Stack.Screen name="Profile" component={AccountScreen} options={{ title: session ? "내 프로필" : "내 계정" }} />
          <Stack.Screen name="Print" component={PrintScreen} options={{ title: "프린트룸" }} />
          <Stack.Screen name="Lists" component={ListsScreen} options={({ route }) => ({
            title: route.params.kind === "lists" ? "영화 리스트" : "티어표",
          })} />
        </Stack.Navigator>
      </NavigationContainer>
    </ArchiveProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {serverOrigin ? (
        <GuideProvider>
          <AuthProvider origin={serverOrigin}>
            <SocialRefreshProvider>
              <NativeApp origin={serverOrigin} />
            </SocialRefreshProvider>
          </AuthProvider>
        </GuideProvider>
      ) : (
        <SafeAreaView style={styles.screen}>
          <Text style={styles.error}>EXPO_PUBLIC_API_URL에 올바른 서버 주소를 입력해 주세요.</Text>
        </SafeAreaView>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fafafa" },
  error: { margin: 24, fontSize: 16, lineHeight: 26, color: "#65656c" },
});
