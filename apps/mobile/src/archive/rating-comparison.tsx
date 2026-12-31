import { useI18n } from "@moviemo/i18n/client";
import { memo, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import type { PersonalArchive } from "@moviemo/types";
import { createThemedStyles } from "../appearance";
import { useAuth } from "../auth";
import { Poster, SkeletonBlock, useUiStyles } from "./components";
import { indexRatingPeers } from "./model";
import type { ArchiveOverview } from "./overview";
import { fetchRatingPeers, indexPeerCounts, ratingPeersPath, type RatingPeer } from "./rating-peers";

interface ComparisonProps {
  origin: string;
  archive: PersonalArchive;
  overview?: ArchiveOverview;
  movieId: string;
  rating: number;
  isAdjusting: boolean;
}

const comparisonDelayMs = 150;

function useRemotePeers(origin: string, path: string | null, revision?: number) {
  const { session } = useAuth();
  const token = session?.access_token;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; peers: RatingPeer[] | null }>();
  const key = JSON.stringify([origin, session?.user.id, path, revision, attempt]);
  useEffect(() => {
    if (!path || !token) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setResult({ key, peers: null });
    }, 30_000);
    void fetchRatingPeers(origin, path, token, controller.signal)
      .then(peers => {
        if (!controller.signal.aborted) setResult({ key, peers });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, peers: null });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [origin, path, token, key]);
  const peers = !token ? null : result?.key === key ? result.peers : undefined;
  return { peers, retry: () => setAttempt(value => value + 1) };
}

export const RatingComparison = memo(function RatingComparison({
  origin, archive, overview, movieId, rating: inputRating, isAdjusting,
}: ComparisonProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const ui = useUiStyles();
  const [selectedId, setSelectedId] = useState<string>();
  const [rating, setRating] = useState<number | null>(overview ? null : inputRating);
  useEffect(() => {
    if (isAdjusting || inputRating === rating) return;
    const timer = setTimeout(() => {
      setRating(inputRating);
      setSelectedId(undefined);
    }, comparisonDelayMs);
    return () => clearTimeout(timer);
  }, [inputRating, rating, isAdjusting]);
  const localIndex = useMemo(() => overview ? null : indexRatingPeers(archive, movieId), [archive, movieId, overview]);
  const counts = useMemo(() => overview && indexPeerCounts(overview.watchedRatings, movieId), [overview, movieId]);
  const tenths = rating === null ? -1 : Math.round(rating * 10);
  const expectedCount = counts?.get(tenths) ?? 0;
  const path = ratingPeersPath(movieId, tenths, expectedCount);
  const remote = useRemotePeers(origin, path, overview?.revision);
  if (rating === null) return null;

  const loading = !!path && remote.peers === undefined;
  const failed = !!path && remote.peers === null;
  const peers: RatingPeer[] = localIndex?.get(tenths) ?? remote.peers ?? [];
  const count = loading || failed ? expectedCount : peers.length;
  const selected = peers.find(({ log }) => log.id === selectedId);

  return (
    <View style={styles.block}>
      <Text style={styles.heading}>
        {t("내 {rating}점은 이런 영화", { rating: rating.toFixed(1) })}
        <Text style={styles.count}>{"  "}{t("{count}편", { count })}</Text>
      </Text>
      {loading && (
        <>
          <Text accessibilityLiveRegion="polite" style={styles.description}>{t("같은 별점의 영화를 불러오고 있어요.")}</Text>
          <View style={styles.loading}>
            {Array.from({ length: Math.min(5, count) }, (_, index) => (
              <View key={index} style={styles.tile}>
                <SkeletonBlock style={{ width: 80, aspectRatio: 2 / 3 }} />
                <SkeletonBlock style={{ width: 60, height: 19 }} />
              </View>
            ))}
          </View>
        </>
      )}
      {failed && (
        <Pressable accessibilityRole="button" onPress={remote.retry} style={styles.retry}>
          <Text style={ui.muted}>{t("비교할 영화를 불러오지 못했어요.")}{" "}<Text style={styles.active}>{t("다시 시도")}</Text></Text>
        </Pressable>
      )}
      {!loading && !failed && (
        <Text style={styles.description}>{peers.length
          ? t("이 영화에도 같은 마음인가요? 포스터를 눌러 당시 감상과 비교해 보세요.")
          : t("아직 같은 점수를 준 다른 영화가 없어요. 이 점수의 첫 기준이 되어줄 영화네요.")}</Text>
      )}
      {peers.length > 0 && (
        <FlatList horizontal key={rating} data={peers} keyExtractor={item => item.movie.id}
          keyboardShouldPersistTaps="handled" initialNumToRender={5} showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => (
            <Pressable style={styles.tile} accessibilityRole="button" accessibilityLabel={t("{title} 감상 비교", { title: item.movie.title })}
              accessibilityState={{ selected: selectedId === item.log.id }}
              onPress={() => setSelectedId(selectedId === item.log.id ? undefined : item.log.id)}>
              <Poster movie={item.movie} origin={origin} style={styles.poster} />
              <Text numberOfLines={1} style={selectedId === item.log.id ? styles.active : ui.muted}>{item.movie.title}</Text>
            </Pressable>
          )} />
      )}
      {selected && (
        <View style={styles.review}>
          <View style={ui.between}>
            <Text style={ui.muted}>{selected.log.watchedOn || t("관람일 미정")}{selected.log.spoiler ? " · " + t("스포일러 포함") : ""}</Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setSelectedId(undefined)}>
              <Text style={styles.active}>{t("감상 접기")}</Text>
            </Pressable>
          </View>
          <Text style={styles.text}>{selected.log.review || t("별점만 남긴 영화예요.")}</Text>
        </View>
      )}
    </View>
  );
});

const useStyles = createThemedStyles(colors => StyleSheet.create({
  block: { gap: 8, marginTop: 18, paddingTop: 18, borderTopWidth: 1, borderColor: colors.border },
  heading: { fontSize: 19, fontWeight: "700", letterSpacing: -0.4, color: colors.text },
  count: { fontSize: 15, fontWeight: "600", color: colors.muted },
  description: { fontSize: 16, lineHeight: 26, color: colors.muted },
  poster: { width: 80, aspectRatio: 2 / 3, borderRadius: 6 },
  loading: { flexDirection: "row", overflow: "hidden" },
  retry: { minHeight: 44, justifyContent: "center" },
  tile: { width: 80, gap: 8, marginRight: 12 },
  review: { backgroundColor: colors.subtle, padding: 14, gap: 8, borderRadius: 14 },
  active: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  text: { color: colors.text, fontSize: 15, lineHeight: 22 },
}));
