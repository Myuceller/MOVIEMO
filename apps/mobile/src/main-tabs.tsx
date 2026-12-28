import { createThemedStyles, useAppearance } from "./appearance";
import { useCallback, type ComponentProps } from "react";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "./auth";
import { CollectionScreen, DiaryScreen, useArchive } from "./archive";
import { FriendsScreen } from "./social";
import { DiscoverScreen } from "./discover";
import { ThemesScreen } from "./themes";
import { DeviceBackupNotice } from "./auth/device-backup-notice";
import type { AppRoutes } from "./navigation";

const tabs = [
  { name: "discover", label: "발견", icon: "compass-outline" },
  { name: "diary", label: "일지", icon: "calendar-outline" },
  { name: "collection", label: "컬렉션", icon: "library-outline" },
  { name: "themes", label: "취향", icon: "pie-chart-outline" },
  { name: "friends", label: "친구", icon: "people-outline" },
] as const;

type HomeTab = typeof tabs[number]["name"];
type IconName = ComponentProps<typeof Ionicons>["name"];

function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useAppearance();
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={styles.icon}>
      <Ionicons name={icon} size={23} color={colors.text} />
    </Pressable>
  );
}

export function MainTabs({ navigation, route }: NativeStackScreenProps<AppRoutes, "Home">) {
  const styles = useStyles();
  const { colors } = useAppearance();
  const { origin, saving } = useArchive();
  const { session, openLogin } = useAuth();
  const tab = route.params?.tab ?? "discover";
  const setTab = useCallback((next: HomeTab, insightId?: string) => {
    navigation.setParams({ tab: next, insightId });
  }, [navigation]);
  const showMovie = (id: string) => navigation.push("Movie", { id });
  const showList = (id?: string) => navigation.push("Lists", { kind: "lists", id });
  const showTier = (id?: string) => navigation.push("Lists", { kind: "tier-lists", id });
  const search = () => navigation.push("Movies", { query: "", page: 1 });
  const member = session && !session.user.is_anonymous;

  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (tab === "discover") return false;
      setTab("discover");
      return true;
    });
    return () => back.remove();
  }, [tab, setTab]));

  const tools = (
    <View style={styles.tools}>
      <Pressable style={styles.tool} onPress={() => showList()}><Text style={styles.toolText}>영화 리스트</Text></Pressable>
      <Pressable style={styles.tool} onPress={() => showTier()}><Text style={styles.toolText}>티어표</Text></Pressable>
      <Pressable style={styles.tool} onPress={() => navigation.push("Print")}><Text style={styles.toolText}>프린트룸</Text></Pressable>
    </View>
  );

  return (
    <SafeAreaView style={styles.full}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="무비모 홈" style={styles.brand} onPress={() => setTab("discover")}>
          <Ionicons name="film" size={24} color="#ff4b21" />
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.title}>Moviemo</Text>
        </Pressable>
        <IconButton icon="settings-outline" label="설정" onPress={() => navigation.push("Settings")} />
        <IconButton icon="search-outline" label="영화 검색" onPress={search} />
        <IconButton icon="earth-outline" label="공개 기록" onPress={() => navigation.push("Community")} />
        {member
          ? <IconButton icon="person-circle-outline" label="내 프로필" onPress={() => navigation.push("Profile")} />
          : <Pressable accessibilityLabel="계정 연결과 기록 백업" accessibilityRole="button"
              disabled={saving} onPress={openLogin} style={styles.backup}>
              <Ionicons name="cloud-upload-outline" size={19} color={colors.accent} />
              <Text style={styles.backupText}>백업</Text>
            </Pressable>}
      </View>
      {member && <DeviceBackupNotice />}
      <View style={styles.full}>
        {tab === "discover" && <DiscoverScreen onSearch={search}
          onThemes={id => setTab("themes", id)} onDiary={() => setTab("diary")} />}
        {tab === "diary" && <DiaryScreen />}
        {tab === "collection" && <CollectionScreen renderTools={tools} />}
        {tab === "themes" && <ThemesScreen initialInsightId={route.params?.insightId} onDetails={showMovie} />}
        {tab === "friends" && <FriendsScreen onSettings={() => navigation.push("Settings")} origin={origin} onMovie={showMovie} onOpenList={showList} onOpenTier={showTier} />}
      </View>
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map(item => {
          const selected = tab === item.name;
          const color = selected ? colors.accent : colors.muted;
          return (
            <Pressable key={item.name} accessibilityRole="tab" accessibilityState={{ selected }}
              style={styles.tab} onPress={() => setTab(item.name)}>
              <View style={[styles.pill, selected && styles.selected]}>
                <Ionicons name={item.icon} size={23} color={color} />
              </View>
              <Text style={[styles.label, { color }]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 10, minHeight: 57 },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4 },
  title: { flexShrink: 1, fontSize: 23, fontWeight: "900", color: colors.text, letterSpacing: -1.2 },
  icon: { width: 43, height: 46, justifyContent: "center", alignItems: "center" },
  tabs: { flexDirection: "row", backgroundColor: colors.card, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tab: { flex: 1, paddingVertical: 6, alignItems: "center", gap: 2 },
  pill: { width: 48, height: 30, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  selected: { backgroundColor: colors.tint },
  label: { fontSize: 11, fontWeight: "700" },
  backup: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 42,
    paddingHorizontal: 10, borderRadius: 22, backgroundColor: colors.tint,
  },
  backupText: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  tools: { flexDirection: "row", gap: 6 },
  tool: { flex: 1, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 12, paddingVertical: 12, borderColor: colors.border },
  toolText: { fontWeight: "700", color: colors.text },
}));
