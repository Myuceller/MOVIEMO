import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { DiscoveryList, DiscoveryOverview } from "@moviemo/types";
import { createThemedStyles, useAppearance } from "./appearance";
import { useArchive } from "./archive";
import { useAuth } from "./auth";
import { listPreview, watchedPercent } from "./discovery-model";
import { discoveryPath } from "./list-discovery-model";
import { getHttpsUrl } from "./movie-detail/watch-providers";
import { requestJson } from "./native-api";
import { socialViewer } from "./social/model";
import { useSocialRefresh } from "./social/requests";

interface ListProps {
  enabled: boolean;
  onBrowseLists: (discoveryId?: string) => void;
}

export function DiscoveryLists({ enabled, onBrowseLists }: ListProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { revision } = useSocialRefresh();
  const { session } = useAuth();
  const { userId } = socialViewer(session);
  return (
    <View style={styles.preview}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={styles.heading}>{t("영화 리스트 둘러보기")}</Text>
        <Pressable style={styles.all} onPress={() => onBrowseLists()} accessibilityRole="button">
          <Text style={styles.link}>{t("전체보기")}</Text>
          <Ionicons name="arrow-forward" size={17} color={colors.muted} />
        </Pressable>
      </View>
      <ListCards key={`${userId}-${revision}`} enabled={enabled} onBrowseLists={onBrowseLists} />
    </View>
  );
}

function ListCards({ enabled, onBrowseLists }: ListProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { session } = useAuth();
  const { origin, archive } = useArchive();
  const viewer = socialViewer(session);
  const { token } = viewer;
  const { width } = useWindowDimensions();
  const [lists, setLists] = useState<DiscoveryList[]>();
  const [attempt, setAttempt] = useState(0);
  const displayCount = width <= 680 ? 1 : width <= 1100 ? 2 : 3;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    requestJson<DiscoveryOverview>(origin, discoveryPath, token, { signal })
      .then(data => {
        if (!signal.aborted) setLists(listPreview(data));
      })
      .catch(() => {
        if (!signal.aborted) setLists([]);
      });
    return () => controller.abort();
  }, [enabled, origin, token, attempt, archive.logs]);

  if (!lists) return <View style={styles.placeholder} />;
  if (!lists.length) {
    return (
      <Pressable style={styles.placeholder} accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}>
        <Text style={styles.link}>{t("리스트 다시 불러오기")}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.cards}>
      {lists.slice(0, displayCount).map(list => {
        const { itemCount, watchedCount, award } = list;
        const percentage = watchedPercent(watchedCount, itemCount);
        const credit = list.kind === "member" ? list.ownerName : t("무비모") + " · " + (list.kind === "award" ? t("영화상") : t("감독"));
        return (
          <Pressable key={list.id} onPress={() => onBrowseLists(list.id)} accessibilityRole="button" style={styles.card}>
            <View style={styles.posters}>
              {list.posters.slice(0, 4).map((poster, index) => {
                const uri = getHttpsUrl(poster.poster);
                if (!uri) return null;
                return (
                  <Image key={poster.id} source={{ uri }} style={[styles.poster, {
                    marginLeft: index ? "-9%" : 0, transform: [{ rotate: ["-8deg", "-3deg", "2deg", "8deg"][index] }],
                  }]} />
                );
              })}
            </View>
            <View style={styles.body}>
              {!award && <Text style={styles.meta} numberOfLines={1}>{credit}</Text>}
              <Text style={styles.title} numberOfLines={2}>{list.kind === "member" ? list.title : t(award?.name || list.title)}</Text>
              {award && <Text style={styles.meta} numberOfLines={1}>{t("{category} 외 {count}개 부문", { category: t(award.categories[0]?.label ?? ""), count: award.categories.length - 1 })}</Text>}
              <View style={styles.row}>
                <Text style={styles.meta}>{viewer.isMember ? t("{watchedCount} / {itemCount}편 관람", { watchedCount, itemCount }) : t("전체 {itemCount}편", { itemCount })}</Text>
                <Text style={styles.meta}>{viewer.isMember ? `${percentage}%` : "—%"}</Text>
              </View>
              <View style={styles.track}>
                {viewer.isMember && <View style={[styles.progress, { width: `${percentage}%` }]} />}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  preview: { paddingTop: 22, gap: 12 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" },
  heading: { fontSize: 20, fontWeight: "700", color: colors.text, letterSpacing: -0.7 },
  all: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  link: { fontSize: 14, fontWeight: "600", color: colors.muted },
  placeholder: { height: 111, backgroundColor: colors.subtle, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cards: { flexDirection: "row", gap: 16 },
  card: {
    flex: 1, flexDirection: "row", padding: 12, minHeight: 111, alignItems: "center", borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.card, gap: 12, borderRadius: 18,
  },
  posters: {
    flexDirection: "row", justifyContent: "center", alignItems: "center", width: "32%", maxWidth: 118,
    backgroundColor: colors.subtle, height: 85, overflow: "hidden", borderRadius: 11,
  },
  poster: { width: "29%", aspectRatio: 2 / 3, borderRadius: 5, borderColor: "#ffffff38", borderWidth: 1 },
  body: { flex: 1, gap: 5 },
  title: { fontSize: 16, color: colors.text, fontWeight: "700", letterSpacing: -0.55 },
  meta: { fontSize: 13, color: colors.muted },
  track: { backgroundColor: colors.subtle, height: 4, borderRadius: 2, overflow: "hidden" },
  progress: { height: 4, backgroundColor: colors.accent },
}));
