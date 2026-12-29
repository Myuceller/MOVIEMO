import { useI18n } from "@moviemo/i18n/client";
import { memo, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import type { PersonalArchive } from "@moviemo/types";
import { createThemedStyles } from "../appearance";
import { Poster, useUiStyles } from "./components";
import { indexRatingPeers } from "./model";

interface ComparisonProps {
  origin: string;
  archive: PersonalArchive;
  movieId: string;
  rating: number;
}

export const RatingComparison = memo(function RatingComparison({ origin, archive, movieId, rating }: ComparisonProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const ui = useUiStyles();
  const [selectedId, setSelectedId] = useState<string>();
  const ratings = useMemo(() => indexRatingPeers(archive, movieId), [archive, movieId]);
  const peers = ratings.get(Math.round(rating * 10)) ?? [];
  const selected = peers.find(({ log }) => log.id === selectedId);

  return (
    <View style={styles.block}>
      <Text style={ui.subheading}>{t("내 {rating}점은 이런 영화 · {count}편", { rating: rating.toFixed(1), count: peers.length })}</Text>
      <Text style={ui.muted}>{peers.length ? t("포스터를 눌러 지난 감상과 비교해 보세요.") : t("아직 같은 점수를 준 다른 영화가 없어요.")}</Text>
      {peers.length > 0 && (
        <FlatList horizontal key={rating} data={peers} keyExtractor={item => item.movie.id}
          keyboardShouldPersistTaps="handled" initialNumToRender={5} showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => (
            <Pressable style={styles.tile} accessibilityRole="button" accessibilityLabel={t("{title} 감상 비교", { title: item.movie.title })}
              accessibilityState={{ selected: selectedId === item.log.id }}
              onPress={() => setSelectedId(selectedId === item.log.id ? undefined : item.log.id)}>
              <Poster movie={item.movie} origin={origin} />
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
  block: { gap: 6 },
  tile: { width: 70, gap: 4, marginRight: 8 },
  review: { backgroundColor: colors.subtle, padding: 14, gap: 8, borderRadius: 14 },
  active: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  text: { color: colors.text, fontSize: 15, lineHeight: 22 },
}));
