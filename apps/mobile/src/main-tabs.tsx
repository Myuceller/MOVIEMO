import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useCallback } from "react";
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { createThemedStyles, useAppearance } from "./appearance";
import { CollectionScreen, DiaryScreen, useArchive } from "./archive";
import { DeviceBackupNotice } from "./auth/device-backup-notice";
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

function FloatingNavigation({ active, notifications, onSelect }: NavigationProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map(item => {
        const selected = active === item.name;
        const color = selected ? colors.onAction : colors.muted;
        const hasNotifications = item.name === "friends" && notifications > 0;
        return (
          <Pressable key={item.name} accessibilityRole="tab" accessibilityState={{ selected }}
            accessibilityLabel={hasNotifications ? t("친구, 새 요청 {notifications}개", { notifications }) : t(item.label)}
            style={[styles.tab, selected && styles.selected]} onPress={() => onSelect(item.name)}>
            <View>
              <Feather name={item.icon} size={20} color={color} />
              {hasNotifications && <View style={styles.dot} />}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color }]}>{t(item.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MainTabs({ navigation, route }: NativeStackScreenProps<AppRoutes, "Home">) {
  const styles = useStyles();
  const { origin, saving } = useArchive();
  const account = useWorkspaceAccount(origin);
  const tab = route.params?.tab ?? "discover";
  const setTab = useCallback((next: HomeTab) => {
    Keyboard.dismiss();
    navigation.setParams({ tab: next, collectionFilter: undefined });
  }, [navigation]);
  const showMovie = (id: string) => navigation.push("Movie", { id });
  const showList = (id?: string) => navigation.push("Lists", { kind: "lists", id });
  const showTier = (id?: string) => navigation.push("Lists", { kind: "tier-lists", id });
  const search = () => navigation.push("Movies", { query: "", page: 1 });

  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (tab === "discover") return false;
      setTab("discover");
      return true;
    });
    return () => back.remove();
  }, [tab, setTab]));

  return (
    <SafeAreaView style={[styles.full, tab === "themes" && styles.spotlight]} edges={["top", "left", "right"]}>
      <WorkspaceHeader account={account} saving={saving} printing={tab === "print"} spotlight={tab === "themes"}
        onHome={() => setTab("discover")} onPrint={() => setTab("print")} onSearch={search}
        onProfile={() => navigation.push("Profile")} />
      {account.hasSession && <DeviceBackupNotice />}
      <SafeAreaView style={styles.full} edges={["bottom"]}>
        <View style={styles.full}>
          {tab === "discover" && <DiscoverScreen accountName={account.profile?.displayName} onSearch={search}
            onBrowseLists={discoveryId => navigation.push("Lists", { kind: "lists", discoveryId })}
            onThemes={() => setTab("themes")} onTaste={insightId => navigation.push("Taste", { insightId })}
            onDiary={() => setTab("diary")} />}
          {tab === "diary" && <DiaryScreen profileName={account.profile?.displayName} />}
          {tab === "collection" && <CollectionScreen profileName={account.profile?.displayName}
            onAddMovie={isFullCollection(route.params) ? search : undefined}
            key={route.params?.collectionFilter ?? "all"} filter={route.params?.collectionFilter}
            onShowAll={() => setTab("collection")}
            onOpenLists={() => showList()} onOpenTiers={() => showTier()} />}
          {tab === "themes" && <ThemesScreen onSearch={search} />}
          {tab === "friends" && <FriendsScreen profile={account.profile} onSettings={() => navigation.push("Settings")}
            origin={origin} onMovie={showMovie} onOpenList={showList} onOpenTier={showTier} />}
          {tab === "print" && <PrintScreen accountName={account.profile?.displayName} />}
          <FloatingNavigation active={tab} notifications={account.notifications} onSelect={setTab} />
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
  dot: { position: "absolute", right: -6, top: -2, width: 8, height: 8, backgroundColor: colors.accent, borderRadius: 4 },
  label: { fontSize: 13, fontWeight: "600", lineHeight: 16 },
}));
