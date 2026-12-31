import { useCallback, useState, type ReactNode } from "react";
import { Animated, BackHandler, Keyboard, StyleSheet, View } from "react-native";
import { FloatingNavigation, tabs, type HomeTab } from "./floating-navigation";
import { useEntrance } from "./taste-motion";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { createThemedStyles } from "./appearance";
import { CollectionScreen, DiaryScreen, useArchive } from "./archive";
import { seoulDate } from "./archive/model";
import { DeviceBackupNotice } from "./auth/device-backup-notice";
import { useAuth } from "./auth";
import { MemberSearchPanel } from "./member-search";
import { DiscoverScreen } from "./discover";
import type { AppRoutes } from "./navigation";
import { GuideOverlay, useGuide } from "./onboarding";
import { features, type TourStepId } from "./onboarding/tour";
import { PrintScreen } from "./print-screen";
import { FriendsScreen } from "./social";
import { ThemesScreen } from "./themes";
import { useWorkspaceAccount, WorkspaceHeader } from "./workspace-header";

const guideStepsOnHome = [
  "collection", "discover", "diary", "themes", "lists", "tier", "friends", "print",
] as const;
// 안내 단계가 보이는 홈 탭.
const guideTabs: Partial<Record<TourStepId, HomeTab>> = {
  collection: "collection",
  ...Object.fromEntries(features.map(feature => [feature.id, feature.tab])),
};

function TabPane({ direction, children }: { direction: number; children: ReactNode }) {
  const entry = useEntrance(240);
  const translateX = entry.interpolate({ inputRange: [0, 1], outputRange: [direction * 12, 0] });
  return <Animated.View style={{ flex: 1, transform: [{ translateX }] }}>{children}</Animated.View>;
}

export function MainTabs({ navigation, route }: NativeStackScreenProps<AppRoutes, "Home">) {
  const styles = useStyles();
  const tab = route.params?.tab ?? "discover";
  const { origin, saving, openMovie, dialogVisible } = useArchive(tab === "discover" || tab === "friends" ? "current" : "full");
  const { session, loading, loginVisible } = useAuth();
  const { showFirstVisitGuide, currentStep } = useGuide();
  const [searchVisible, setSearchVisible] = useState(false);
  const account = useWorkspaceAccount(origin, tab === "friends");
  const [diaryMonth, setDiaryMonth] = useState(() => seoulDate().slice(0, 7));
  const setTab = useCallback((next: HomeTab) => {
    Keyboard.dismiss();
    setSearchVisible(false);
    const currentIndex = tabs.findIndex(item => item.name === tab);
    const nextIndex = tabs.findIndex(item => item.name === next);
    const tabDirection = currentIndex < 0 || nextIndex < 0 ? 0 : Math.sign(nextIndex - currentIndex);
    navigation.setParams({ tab: next, tabDirection, collectionFilter: undefined });
  }, [navigation, tab]);
  const showMovie = (id: string) => navigation.push("Movie", { id });
  const showList = (id?: string) => navigation.push("Lists", { kind: "lists", id });
  const showTier = (id?: string) => navigation.push("Lists", { kind: "tier-lists", id });
  const search = () => navigation.push("Movies", { query: "", page: 1 });

  useFocusEffect(useCallback(() => {
    if (!loading && !loginVisible && !dialogVisible && !searchVisible) showFirstVisitGuide();
  }, [loading, loginVisible, dialogVisible, searchVisible, showFirstVisitGuide]));

  useFocusEffect(useCallback(() => {
    const guideTab = currentStep ? guideTabs[currentStep] : undefined;
    if (guideTab && tab !== guideTab) setTab(guideTab);
  }, [currentStep, tab, setTab]));

  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (searchVisible) {
        setSearchVisible(false);
        return true;
      }
      if (tab === "discover") return false;
      setTab("discover");
      return true;
    });
    return () => back.remove();
  }, [tab, setTab, searchVisible]));

  return (
    <SafeAreaView style={[styles.full, tab === "themes" && styles.spotlight]} edges={["top", "left", "right"]}>
      <WorkspaceHeader account={account} saving={saving} printing={tab === "print"} spotlight={tab === "themes"}
        onHome={() => setTab("discover")} onPrint={() => setTab("print")}
        onSearch={account.hasSession ? () => setSearchVisible(open => !open) : search}
        onAccount={() => {
          setSearchVisible(false);
          if (account.hasSession) navigation.push("Profile");
          else navigation.push("Settings");
        }} />
      {account.hasSession && <DeviceBackupNotice />}
      <SafeAreaView style={styles.full} edges={["bottom"]}>
        <View style={styles.full}>
          <TabPane key={tab} direction={route.params?.tabDirection ?? 0}>
            {tab === "discover" && <DiscoverScreen obscured={searchVisible} accountName={account.profile?.displayName} onSearch={search}
              onBrowseLists={discoveryId => navigation.push("Lists", { kind: "lists", discoveryId, browseLists: true })}
              onThemes={() => setTab("themes")} onTaste={(insightId, card) => {
                if (navigation.isFocused()) navigation.navigate("Taste", { insightId, card });
              }}
              onDiary={() => {
                setDiaryMonth(seoulDate().slice(0, 7));
                setTab("diary");
              }} />}
            {tab === "diary" && <DiaryScreen month={diaryMonth} onMonth={setDiaryMonth} profileName={account.profile?.displayName} />}
            {tab === "collection" && <CollectionScreen profileName={account.profile?.displayName}
              onAddMovie={route.params?.collectionFilter === "reviews" ? undefined : search}
              key={route.params?.collectionFilter ?? "all"} filter={route.params?.collectionFilter}
              onShowAll={() => setTab("collection")}
              onOpenLists={() => showList()} onOpenTiers={() => showTier()} />}
            {tab === "themes" && <ThemesScreen onSearch={search} />}
            {tab === "friends" && <FriendsScreen profile={account.profile} onSettings={() => navigation.push("Settings")}
              origin={origin} onMovie={showMovie} onOpenList={showList} onOpenTier={showTier} />}
            {tab === "print" && <PrintScreen accountName={account.profile?.displayName} />}
          </TabPane>
          <FloatingNavigation active={tab} notifications={account.notifications} onSelect={setTab} />
          {searchVisible && account.hasSession && session && <MemberSearchPanel origin={origin}
            token={session.access_token} onClose={() => setSearchVisible(false)}
            onRecord={openMovie} onDetails={showMovie} onProfile={id => navigation.push("MemberProfile", { id })}
            onMovieSearch={query => navigation.push("Movies", { query, page: 1, moviesOnly: true })} />}
        </View>
      </SafeAreaView>
      <GuideOverlay steps={guideStepsOnHome} />
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.background },
  spotlight: { backgroundColor: colors.card },
}));
