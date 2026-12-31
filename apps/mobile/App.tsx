import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, type RefObject } from "react";
import { DarkTheme, DefaultTheme, NavigationContainer, StackActions, useNavigationContainerRef } from "@react-navigation/native";
import { createNativeStackNavigator, type NativeStackScreenProps } from "@react-navigation/native-stack";
import { serverOrigin } from "./src/server-origin";
import { StatusBar } from "expo-status-bar";
import { StyleSheet, View } from "react-native";
import { MotionProvider } from "./src/press-feedback";
import { ScreenHeader } from "./src/screen-header";
import type { Movie } from "@moviemo/types";
import { Text, useAppFonts } from "./src/typography";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ArchiveProvider, useArchive } from "./src/archive";
import { AuthProvider, useAuth } from "./src/auth";
import { MovieDetailPage } from "./src/movie-detail/movie-detail-page";
import { FilmsPage } from "./src/movie-search";
import { type AppRoutes } from "./src/navigation";
import { MovieLayout } from "./src/movie-layout";
import { FriendsScreen, GroupScreen, MemberProfileScreen, ProfileScreen } from "./src/social";
import { SocialRefreshProvider } from "./src/social/requests";
import { MainTabs } from "./src/main-tabs";
import { TasteDialog } from "./src/taste-dialog";
import type { BoardDraft } from "./src/list-model";
import { ListsScreen } from "./src/lists";
import { MemberDraftProvider } from "./src/member-draft-provider";
import { SettingsScreen } from "./src/settings";
import { AppearanceProvider, useAppearance } from "./src/appearance";
import { LanguageProvider } from "./src/language";
import { GuideOverlay, GuideProvider, useGuide } from "./src/onboarding";
import { AlertHost } from "./src/app-alert";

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

const guideStepsOnSearch = ["poster"] as const;

function MoviesScreen({ route, navigation }: NativeStackScreenProps<AppRoutes, "Movies">) {
  const { origin, openMovie } = useArchive();
  const { page, query } = route.params;
  const { phase, isGuideVisible } = useGuide();
  // 연습 기록을 마치면 홈으로 돌아와 다음에 볼 것을 묻는다.
  useEffect(() => {
    if (isGuideVisible && phase.kind === "ask") navigation.popTo("Home", { tab: "collection" });
  }, [isGuideVisible, phase.kind, navigation]);
  return (
    <View style={styles.fill}>
      <MovieLayout key={page}>
        <FilmsPage
          initialMoviesOnly={route.params.moviesOnly}
          baseUrl={origin}
          query={query}
          page={page}
          onProfile={id => navigation.push("MemberProfile", { id })}
          onSearch={nextQuery => navigation.setParams({ query: nextQuery, page: 1 })}
          onPage={nextPage => navigation.setParams({ page: nextPage })}
          onRecord={openMovie}
          onDetails={id => navigation.push("Movie", { id })}
        />
      </MovieLayout>
      <GuideOverlay steps={guideStepsOnSearch} />
    </View>
  );
}

function AccountScreen({ route, navigation }: AccountScreenProps) {
  const { origin } = useArchive(route.name === "Profile" ? "full" : "current");
  const props = {
    origin,
    onSettings: () => navigation.push("Settings"),
    onMovie: (id: string) => navigation.push("Movie", { id }),
    onOpenList: (id: string) => navigation.push("Lists", { kind: "lists", id }),
    onOpenTier: (id: string) => navigation.push("Lists", { kind: "tier-lists", id }),
  };
  if (route.name === "Profile") {
    return <ProfileScreen {...props} onCollection={(collectionFilter = "all") =>
      navigation.popTo("Home", { tab: "collection", collectionFilter })} />;
  }
  if (route.name === "MemberProfile") {
    return <MemberProfileScreen {...props} profileId={route.params.id} />;
  }
  if (route.name === "Group") {
    return <GroupScreen {...props} groupId={route.params.id} sharedListId={route.params.sharedListId}
      onLeave={navigation.goBack} />;
  }
  return <FriendsScreen {...props} initialTab="public" />;
}

function NativeApp({ origin, pendingTierRef }: {
  origin: string;
  pendingTierRef: RefObject<BoardDraft | null>;
}) {
  const { t } = useI18n();
  const { colors, isDark } = useAppearance();
  const navigation = useNavigationContainerRef<AppRoutes>();
  const { session, openLogin, loginVisible, loading } = useAuth();

  // 계정 연결 시 ArchiveProvider가 이전 계정의 화면을 초기화한다.
  // 사용자가 명시적으로 넘긴 티어표만 되돌리고 새 계정의 저장 확인을 기다린다.
  function resumeTier() {
    if (!session || session.user.is_anonymous || !pendingTierRef.current) return;
    const guestTier = pendingTierRef.current;
    pendingTierRef.current = null;
    navigation.navigate("Lists", { kind: "tier-lists", id: "new", guestTier });
  }

  useEffect(() => {
    if (loginVisible || loading || !pendingTierRef.current) return;
    // 계정 연결을 취소하거나 기존 편집기가 유지되면 복사본을 남기지 않는다.
    if (!session || session.user.is_anonymous || navigation.getCurrentRoute()?.name === "Lists") {
      pendingTierRef.current = null;
    }
  }, [loginVisible, loading, session, navigation, pendingTierRef]);

  // 상세 화면은 항상 새로 쌓고, 보던 화면으로 돌아오면 기록 창을 다시 연다.
  function openDetailsFromRecord(movie: Movie, onReturn: () => void) {
    if (!navigation.isReady()) return onReturn();
    const origin = navigation.getCurrentRoute()?.key;
    navigation.dispatch(StackActions.push("Movie", { id: movie.id }));
    const unsubscribe = navigation.addListener("state", () => {
      if (navigation.getCurrentRoute()?.key !== origin) return;
      unsubscribe();
      onReturn();
    });
  }

  function connectForTier(draft: BoardDraft) {
    pendingTierRef.current = draft;
    openLogin();
  }

  return (
    <ArchiveProvider origin={origin} onDetails={openDetailsFromRecord}>
      <MemberDraftProvider>
      <NavigationContainer ref={navigation} onReady={resumeTier} theme={isDark ? DarkTheme : DefaultTheme}>
        <Stack.Navigator screenOptions={{
          statusBarStyle: isDark ? "light" : "dark",
          header: props => <ScreenHeader {...props} />,
          contentStyle: { backgroundColor: colors.background },
        }}>
          <Stack.Screen name="Home" component={MainTabs} options={{ headerShown: false }} />
          <Stack.Screen name="Taste" component={TasteDialog} options={{
            headerShown: false, presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" },
          }} />
          <Stack.Screen name="Movies" component={MoviesScreen} options={{ title: t("영화 검색") }} />
          <Stack.Screen name="Movie" component={MovieScreen} options={{ title: t("영화 상세") }} />
          <Stack.Screen name="Community" component={AccountScreen} options={{ title: t("공개 기록") }} />
          <Stack.Screen name="MemberProfile" component={AccountScreen} options={{ title: t("회원 프로필") }} />
          <Stack.Screen name="Group" component={AccountScreen} options={({ route }) => ({
            title: route.params.sharedListId ? t("공유 리스트") : t("그룹"),
          })} />
          <Stack.Screen name="Profile" component={AccountScreen} options={{ title: session ? t("내 프로필") : t("내 계정") }} />
          <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: t("계정 설정") }} />
          <Stack.Screen name="Lists" options={({ route }) => ({
            title: route.params.kind === "lists" ? t("영화 리스트") : t("티어표"),
          })}>
            {props => <ListsScreen {...props} onConnectForTier={connectForTier} />}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
      </MemberDraftProvider>
    </ArchiveProvider>
  );
}

function Root() {
  const { t } = useI18n();
  const pendingTierRef = useRef<BoardDraft | null>(null);
  const { isDark } = useAppearance();
  return (
    <SafeAreaProvider>
      <StatusBar style={isDark ? "light" : "dark"} />
      <AlertHost root />
      {serverOrigin ? (
        <GuideProvider>
          <AuthProvider origin={serverOrigin}>
            <SocialRefreshProvider>
              <NativeApp origin={serverOrigin} pendingTierRef={pendingTierRef} />
            </SocialRefreshProvider>
          </AuthProvider>
        </GuideProvider>
      ) : (
        <SafeAreaView style={styles.screen}>
          <Text style={styles.error}>{t("EXPO_PUBLIC_API_URL에 올바른 서버 주소를 입력해 주세요.")}</Text>
        </SafeAreaView>
      )}
    </SafeAreaProvider>
  );
}

export default function App() {
  const fontsReady = useAppFonts();
  if (!fontsReady) return null;

  return (
    <AppearanceProvider>
      <LanguageProvider>
        <MotionProvider>
          <Root />
        </MotionProvider>
      </LanguageProvider>
    </AppearanceProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: "#fafafa" },
  error: { margin: 24, fontSize: 16, lineHeight: 26, color: "#65656c" },
});
