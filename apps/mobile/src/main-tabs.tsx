import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useCallback, useState, type ReactNode } from "react";
import { Animated, BackHandler, Keyboard, StyleSheet, View } from "react-native";
import { Text } from "./typography";
import { useEntrance, useTabOffset } from "./taste-motion";
import { FeedbackButton } from "./press-feedback";
import Feather from "@expo/vector-icons/Feather";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { createThemedStyles, useAppearance } from "./appearance";
import { CollectionScreen, DiaryScreen, useArchive } from "./archive";
import { seoulDate } from "./archive/model";
import { DeviceBackupNotice } from "./auth/device-backup-notice";
import { useAuth } from "./auth";
import { MemberSearchPanel } from "./member-search";
import { DiscoverScreen } from "./discover";
import type { AppRoutes } from "./navigation";
import { isFullCollection } from "./onboarding/hints";
import { PrintScreen } from "./print-screen";
import { FriendsScreen } from "./social";
import { ThemesScreen } from "./themes";
import { useWorkspaceAccount, WorkspaceHeader } from "./workspace-header";

const tabs = [
  { name: "discover", label: defineMessage("발견"), icon: "compass" },
  { name: "diary", label: defineMessage("일지"), icon: "calendar" },
  { name: "collection", label: defineMessage("컬렉션"), icon: "book-open" },
  { name: "themes", label: defineMessage("취향"), icon: "pie-chart" },
  { name: "friends", label: defineMessage("친구"), icon: "users" },
] as const;

type HomeTab = NonNullable<AppRoutes["Home"]>["tab"];

interface NavigationProps {
  active: HomeTab;
  notifications: number;
  onSelect: (tab: HomeTab) => void;
}

function TabPane({ direction, children }: { direction: number; children: ReactNode }) {
  const entry = useEntrance(240);
  const translateX = entry.interpolate({ inputRange: [0, 1], outputRange: [direction * 12, 0] });
  return <Animated.View style={{ flex: 1, transform: [{ translateX }] }}>{children}</Animated.View>;
}

function FloatingNavigation({ active, notifications, onSelect }: NavigationProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [tabWidth, setTabWidth] = useState(0);
  const activeIndex = tabs.findIndex(tab => tab.name === active);
  const translateX = useTabOffset(Math.max(0, activeIndex), tabWidth);
  const notificationLabel = notifications > 99 ? "99+" : String(notifications);
  const badgeWidth = 16 + 5 * (notificationLabel.length - 1);
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {activeIndex >= 0 && tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[styles.indicator, { width: tabWidth, transform: [{ translateX }] }]}
        />
      )}
      {tabs.map((item, index) => {
        const selected = active === item.name;
        const color = selected ? colors.onAction : colors.muted;
        const hasNotifications = item.name === "friends" && notifications > 0;
        return (
          <FeedbackButton key={item.name} accessibilityRole="tab" accessibilityState={{ selected }}
            accessibilityLabel={hasNotifications ? t("친구, 새 요청 {notifications}개", { notifications }) : t(item.label)}
            onLayout={index === 0 ? event => setTabWidth(event.nativeEvent.layout.width) : undefined}
            style={[styles.tab, selected && !tabWidth && styles.selected]} onPress={() => onSelect(item.name)}>
            <View>
              <Feather name={item.icon} size={20} color={color} />
              {hasNotifications && <View style={[styles.badge, { width: badgeWidth }]}>
                <Text numberOfLines={1} allowFontScaling={false} style={styles.count}>{notificationLabel}</Text>
              </View>}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color }]}>{t(item.label)}</Text>
          </FeedbackButton>
        );
      })}
    </View>
  );
}

export function MainTabs({ navigation, route }: NativeStackScreenProps<AppRoutes, "Home">) {
  const styles = useStyles();
  const tab = route.params?.tab ?? "discover";
  const { origin, saving, openMovie } = useArchive(tab === "discover" || tab === "friends" ? "current" : "full");
  const { session } = useAuth();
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
        onProfile={() => {
          setSearchVisible(false);
          navigation.push("Profile");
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
              onAddMovie={isFullCollection(route.params) ? search : undefined}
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
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.background },
  spotlight: { backgroundColor: colors.card },
  tabs: {
    position: "absolute", left: 14, right: 14, bottom: 12, flexDirection: "row",
    backgroundColor: colors.card + "f5", borderRadius: 48, padding: 7, boxShadow: "0 8px 28px #00000020",
  },
  tab: { flex: 1, minHeight: 56, borderRadius: 36, justifyContent: "center", alignItems: "center", gap: 3 },
  selected: { backgroundColor: colors.action },
  indicator: {
    position: "absolute", left: 7, top: 7, bottom: 7, borderRadius: 36, backgroundColor: colors.action,
  },
  badge: { position: "absolute", left: 14, top: -6,
    alignItems: "center", backgroundColor: colors.accent, borderRadius: 9 },
  count: { color: "#fff", fontSize: 10, lineHeight: 16, fontWeight: "800" },
  label: { fontSize: 13, fontWeight: "600", lineHeight: 16 },
}));
