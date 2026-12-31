import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { useLayoutEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode, type RefObject } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { AppRoutes } from "../navigation";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform,
  RefreshControl, ScrollView, StyleSheet, View,
} from "react-native";
import { Text, TextInput } from "../typography";
import { FeedbackButton } from "../press-feedback";
import type { Movie } from "@moviemo/types";
import { useGuide } from "../onboarding";
import { showAlert } from "../app-alert";
export { Avatar } from "./avatar";

export const useSocialStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 18, gap: 16, paddingBottom: 56, maxWidth: 780, alignSelf: "center", width: "100%" },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 12, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  wrap: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  stack: { gap: 10 },
  grow: { flex: 1, minWidth: 0, gap: 4 },
  heading: { color: colors.text, fontSize: 32, letterSpacing: -1.4, fontWeight: "800" },
  title: { color: colors.text, fontSize: 18, fontWeight: "700", letterSpacing: -0.4 },
  label: { color: colors.text, fontSize: 15, fontWeight: "600" },
  caption: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  note: { color: colors.secondary, fontSize: 15, lineHeight: 23 },
  accent: { color: colors.accentText, fontWeight: "700" },
  circleButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  search: { backgroundColor: colors.subtle, minHeight: 48, paddingHorizontal: 16, borderRadius: 26 },
  searchInput: { color: colors.text, fontSize: 15, minHeight: 46, paddingVertical: 8 },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border },
  tab: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", paddingVertical: 12, marginBottom: -1, borderBottomWidth: 3, borderBottomColor: "transparent" },
  currentTab: { borderBottomColor: colors.text },
  tabLabel: { color: colors.muted, fontSize: 19, letterSpacing: -0.6, textAlign: "center", fontWeight: "700" },
  currentTabLabel: { color: colors.text },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.tint, alignItems: "center", justifyContent: "center" },
  poster: { width: 52, height: 78, borderRadius: 8, backgroundColor: colors.subtle },
  field: { backgroundColor: colors.card, fontSize: 16, color: colors.text, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 14, minHeight: 46 },
  button: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 22, minHeight: 42, justifyContent: "center", alignItems: "center", backgroundColor: colors.subtle, maxWidth: "100%" },
  active: { backgroundColor: colors.action },
  buttonLabel: { fontWeight: "700", fontSize: 14, color: colors.secondary, textAlign: "center" },
  light: { color: colors.onAction },
  quiet: { alignSelf: "flex-end", minHeight: 36, backgroundColor: "transparent", paddingVertical: 6, paddingHorizontal: 6 },
  dim: { opacity: 0.5 },
  center: { padding: 20, alignItems: "center", gap: 12 },
}));

function BackToTopButton({ scroll }: { scroll: RefObject<ComponentRef<typeof ScrollView> | null> }) {
  const { t } = useI18n();
  const navigation = useNavigation<NativeStackNavigationProp<AppRoutes>>();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <IconButton icon="arrow-up" label={t("맨 위로")} onPress={() => scroll.current?.scrollTo({ y: 0 })} />,
    });
    return () => navigation.setOptions({ headerRight: undefined });
  }, [navigation, scroll, t]);
  return null;
}

export function Page({ children, floatingMenu, onRefresh, backToTop }: {
  children: ReactNode;
  floatingMenu?: boolean;
  onRefresh?: () => void;
  backToTop?: boolean;
}) {
  const styles = useSocialStyles();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const { isGuideVisible } = useGuide();
  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        ref={scroll}
        scrollEnabled={!isGuideVisible}
        scrollEventThrottle={backToTop ? 100 : undefined}
        onScroll={backToTop ? event => setShowBackToTop(event.nativeEvent.contentOffset.y > 180) : undefined}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={false} onRefresh={onRefresh} /> : undefined}
        contentContainerStyle={[styles.content, floatingMenu && { paddingBottom: 108 }]}
      >
        {children}
      </ScrollView>
      {backToTop && showBackToTop && <BackToTopButton scroll={scroll} />}
    </KeyboardAvoidingView>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  selected?: boolean;
  primary?: boolean;
  quiet?: boolean;
  disabled?: boolean;
}

export function Action({ label, onPress, selected, primary, disabled, quiet }: ButtonProps) {
  const styles = useSocialStyles();
  return (
    <FeedbackButton
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, quiet && styles.quiet, (selected || primary) && styles.active,
        (pressed || disabled) && styles.dim,
      ]}
    >
      <Text style={[styles.buttonLabel, quiet && styles.caption, (selected || primary) && styles.light]}>{label}</Text>
    </FeedbackButton>
  );
}

export function IconButton({ icon, label, onPress }: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
}) {
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  return (
    <FeedbackButton accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.circleButton, pressed && styles.dim]}>
      <Ionicons name={icon} size={20} color={colors.text} />
    </FeedbackButton>
  );
}

interface ChoicesProps<T extends string> {
  labels: Record<T, string>;
  selected: T;
  disabled?: boolean;
  onSelect: (value: T) => void;
}

export function SectionTabs<T extends string>({ labels, selected, onSelect, notification }: ChoicesProps<T> & {
  notification?: { tab: T; label: string };
}) {
  const styles = useSocialStyles();
  const tabs = Object.keys(labels) as T[];
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(tab => (
        <FeedbackButton
          key={tab}
          accessibilityRole="tab"
          accessibilityLabel={notification?.tab === tab ? labels[tab] + ", " + notification.label : labels[tab]}
          accessibilityState={{ selected: selected === tab }}
          onPress={() => onSelect(tab)}
          style={[styles.tab, selected === tab && styles.currentTab]}
        >
          <Text style={[styles.tabLabel, tabs.length > 2 && { fontSize: 16 }, selected === tab && styles.currentTabLabel]}>
            {labels[tab]}{notification?.tab === tab && <Text style={styles.accent}> •</Text>}
          </Text>
        </FeedbackButton>
      ))}
    </View>
  );
}

export function Choices<T extends string>({ labels, selected, disabled, onSelect }: ChoicesProps<T>) {
  const styles = useSocialStyles();
  return (
    <View style={styles.wrap}>
      {(Object.keys(labels) as T[]).map(id => (
        <Action key={id} label={labels[id]} selected={id === selected} disabled={disabled} onPress={() => onSelect(id)} />
      ))}
    </View>
  );
}

export function SearchField({ placeholder, initialQuery = "", onSearch }: {
  initialQuery?: string;
  placeholder: string;
  onSearch: (text: string) => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const [query, setQuery] = useState(initialQuery);
  function submit() {
    onSearch(query.trim());
  }
  return (
    <View style={[styles.row, styles.search]}>
      <Ionicons name="search-outline" color={colors.muted} size={20} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.searchInput, styles.grow]}
        autoCorrect={false}
        value={query}
        maxLength={60}
        onChangeText={setQuery}
        returnKeyType="search"
        onSubmitEditing={submit}
        clearButtonMode="while-editing"
      />
      <FeedbackButton accessibilityRole="button" onPress={submit} hitSlop={10}>
        <Text style={styles.label}>{t("검색")}</Text>
      </FeedbackButton>
    </View>
  );
}

export function Pager({ page, hasNext, onPage }: {
  page: number;
  hasNext: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  if (!hasNext && page === 1) return null;
  return (
    <View style={styles.row}>
      <Action label={t("이전")} disabled={page === 1} onPress={() => onPage(page - 1)} />
      <Text style={[styles.label, { flex: 1, textAlign: "center" }]}>{page}</Text>
      <Action label={t("다음")} disabled={!hasNext} onPress={() => onPage(page + 1)} />
    </View>
  );
}

export function MovieRow({ movie, onPress, detail }: {
  movie: Movie;
  onPress: (id: string) => void;
  detail?: string;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <FeedbackButton accessibilityRole="button" style={styles.row} onPress={() => onPress(movie.id)}>
      {movie.poster?.startsWith("https://") && (
        <Image style={styles.poster} source={{ uri: movie.poster }} />
      )}
      <View style={styles.grow}>
        <Text style={styles.label}>{movie.title}</Text>
        <Text style={styles.caption}>{[movie.year, ...movie.genres.map(genre => t(genre))].filter(Boolean).join(" · ")}</Text>
        {!!detail && <Text style={styles.accent}>{detail}</Text>}
      </View>
    </FeedbackButton>
  );
}

export function confirmAction(
  label: string,
  message: string,
  onConfirm: () => void,
  style: "destructive" | "default" = "destructive",
) {
  const t = getTranslator(getClientLocale());
  showAlert(label, message, [
    { text: t("취소"), style: "cancel" },
    { text: label, style, onPress: onConfirm },
  ]);
}

export function Loading() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return <ActivityIndicator style={styles.center} color="#ff4b21" accessibilityLabel={t("불러오는 중")} />;
}
