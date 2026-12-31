import { useI18n } from "@moviemo/i18n/client";
import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Text, TextInput } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { createThemedStyles, useAppearance } from "../appearance";
import { sortLabels, type SortOrder } from "./model";
import { GuideTarget } from "../onboarding";

interface CollectionNavigation {
  onOpenLists: () => void;
  onOpenTiers: () => void;
}

export function CollectionTabs({ onOpenLists, onOpenTiers }: CollectionNavigation) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();
  const showIcons = width >= 360 && fontScale <= 1.15;

  const tabs = [
    { label: t("기록"), icon: "list", onPress: undefined },
    { label: t("리스트"), icon: "book-open", onPress: onOpenLists, guideStep: "lists" },
    { label: t("티어표 만들기"), icon: "sliders", onPress: onOpenTiers, guideStep: "tier" },
  ] as const;

  return (
    <View style={styles.toolbar}>
      <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel={t("컬렉션 보기")}>
        {tabs.map(tab => {
          const selected = !tab.onPress;
          return (
            <FeedbackButton key={tab.label} accessibilityRole="tab" accessibilityState={{ selected }}
              onPress={tab.onPress} style={[styles.tab, selected && styles.currentTab]}>
              {showIcons && <Feather name={tab.icon} size={14} color={selected ? colors.text : colors.muted} />}
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.tabText, selected && styles.currentText]}>
                {tab.label}
              </Text>
              {"guideStep" in tab && <GuideTarget step={tab.guideStep} style={StyleSheet.absoluteFill} />}
            </FeedbackButton>
          );
        })}
      </View>
    </View>
  );
}

export interface CollectionFilters {
  order: SortOrder;
  repeatOnly: boolean;
  pageSize: number;
  query: string;
}

function MenuOption({ label, selected, onSelect }: { label: string; selected: boolean; onSelect: () => void }) {
  const { colors } = useAppearance();
  const styles = useStyles();
  return (
    <FeedbackButton accessibilityRole="button" accessibilityState={{ selected }} style={styles.option} onPress={onSelect}>
      <Text style={[styles.optionText, selected && styles.selectedOption]}>{label}</Text>
      {selected && <Feather name="check" size={16} color={colors.accentText} />}
    </FeedbackButton>
  );
}

export function CollectionControls({ filters, repeatCount, onChange }: {
  filters: CollectionFilters;
  repeatCount: number;
  onChange: (filters: CollectionFilters) => void;
}) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  const [menu, setMenu] = useState<"sort" | "size" | null>(null);
  const { order, pageSize, repeatOnly, query } = filters;

  function update(change: Partial<CollectionFilters>) {
    setMenu(null);
    onChange({ ...filters, ...change });
  }

  return (
    <>
      <View style={styles.search}>
        <Feather name="search" color={colors.muted} size={18} />
        <TextInput accessibilityLabel={t("영화 기록 검색")} value={query} placeholder={t("영화 제목, 장르, 감상 검색")}
          placeholderTextColor={colors.muted} style={styles.input} returnKeyType="search"
          onChangeText={text => update({ query: text })} onFocus={() => setMenu(null)} />
        {!!query && (
          <FeedbackButton accessibilityRole="button" hitSlop={6} onPress={() => update({ query: "" })}>
            <Text style={styles.clear}>{t("지우기")}</Text>
          </FeedbackButton>
        )}
      </View>
      <View style={styles.strip}>
        <FeedbackButton accessibilityRole="button" accessibilityLabel={t("정렬 {order}", { order: t(sortLabels[order]) })}
          accessibilityState={{ expanded: menu === "sort" }}
          style={[styles.dropdown, styles.sort, menu === "sort" && styles.active]}
          onPress={() => setMenu(menu === "sort" ? null : "sort")}>
          <Text style={styles.controlText} numberOfLines={1} adjustsFontSizeToFit>{t(sortLabels[order])}</Text>
          <Feather name={menu === "sort" ? "chevron-up" : "chevron-down"} size={17} color={colors.muted} />
        </FeedbackButton>
        <FeedbackButton accessibilityRole="button" accessibilityState={{ selected: repeatOnly }}
          style={[styles.repeat, repeatOnly && styles.active]} onPress={() => update({ repeatOnly: !repeatOnly })}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.controlText, !repeatOnly && styles.inactive]}>
            {t("다시 본 영화 {count}", { count: repeatCount })}
          </Text>
        </FeedbackButton>
        <FeedbackButton accessibilityRole="button" accessibilityLabel={t("한 페이지에 {count}편씩 보기", { count: pageSize })}
          accessibilityState={{ expanded: menu === "size" }}
          style={[styles.dropdown, menu === "size" && styles.active]}
          onPress={() => setMenu(menu === "size" ? null : "size")}>
          <Text style={styles.controlText} numberOfLines={1} adjustsFontSizeToFit>{t("{count}편씩", { count: pageSize })}</Text>
          <Feather name={menu === "size" ? "chevron-up" : "chevron-down"} size={17} color={colors.muted} />
        </FeedbackButton>
      </View>
      {menu && (
        <View style={styles.panel}>
          {menu === "sort" ? (Object.keys(sortLabels) as SortOrder[]).map(key => (
            <MenuOption key={key} label={t(sortLabels[key])} selected={order === key} onSelect={() => update({ order: key })} />
          )) : [10, 20, 50].map(size => (
            <MenuOption key={size} label={t("{count}편씩 보기", { count: size })} selected={pageSize === size} onSelect={() => update({ pageSize: size })} />
          ))}
        </View>
      )}
    </>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  toolbar: { paddingVertical: 14, marginBottom: 18, borderTopWidth: 1, borderTopColor: colors.text },
  tabs: { backgroundColor: colors.subtle, borderRadius: 25, padding: 4, flexDirection: "row" },
  tab: { flex: 1, minHeight: 42, gap: 4, flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 22 },
  tabText: { fontSize: 12, color: colors.muted, fontWeight: "600", flexShrink: 1 },
  currentTab: {
    backgroundColor: colors.selected, shadowColor: "#000", shadowRadius: 6, shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  currentText: { color: colors.text },
  search: { flexDirection: "row", alignItems: "center", paddingHorizontal: 2, gap: 10 },
  input: { flex: 1, color: colors.text, fontSize: 16, minHeight: 48, padding: 0 },
  clear: { fontSize: 14, color: colors.muted, paddingVertical: 12 },
  strip: { flexDirection: "row", borderColor: colors.border, borderTopWidth: 1, borderBottomWidth: 1 },
  dropdown: {
    flex: 1, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4, paddingLeft: 10,
    paddingRight: 6, minHeight: 48, borderRightWidth: 1, borderRightColor: colors.border,
  },
  sort: { flex: 1.12 },
  controlText: { flexShrink: 1, fontSize: 14, letterSpacing: -0.2, fontWeight: "700", color: colors.text },
  repeat: { paddingHorizontal: 10, justifyContent: "center", borderRightWidth: 1, borderRightColor: colors.border, maxWidth: "36%" },
  active: { backgroundColor: colors.subtle },
  inactive: { color: colors.muted },
  panel: { borderRadius: 14, borderColor: colors.border, borderWidth: 1, backgroundColor: colors.card, padding: 6, marginTop: 6 },
  option: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 },
  optionText: { color: colors.text, fontSize: 16, fontWeight: "600" },
  selectedOption: { color: colors.accentText },
}));
