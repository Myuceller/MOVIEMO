import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { Text } from "../typography";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { SocialRecord } from "@moviemo/types";
import { useAppearance } from "../appearance";
import { useAccount } from "./requests";
import { SafetyActions } from "./safety";
import { Action, Avatar, useSocialStyles } from "./ui";

export function RecordPoster({ record }: { record: SocialRecord }) {
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const { poster } = record.movie;
  return (
    <View style={[styles.poster, { width: 72, height: 108, alignItems: "center", justifyContent: "center" }]}>
      {poster?.startsWith("https://")
        ? <Image style={{ width: "100%", height: "100%", borderRadius: 8 }} source={{ uri: poster }} />
        : <Ionicons name="film-outline" size={22} color={colors.muted} />}
    </View>
  );
}

export function Review({ record, onProfile }: {
  record: SocialRecord;
  onProfile?: (id: string) => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const { onMovie } = useAccount();
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.card}>
      {onProfile && (
        <Pressable style={styles.row} accessibilityRole="button" onPress={() => onProfile(record.userId)}>
          <Avatar name={record.displayName} uri={record.avatarUrl} titleId={record.equippedTitle} size={34} animate={false} />
          <Text style={[styles.label, styles.grow, { fontSize: 13 }]} numberOfLines={1}>{record.displayName}</Text>
          <Text style={[styles.caption, { fontSize: 11 }]}>{record.createdAt.slice(0, 10).replaceAll("-", ".")}</Text>
        </Pressable>
      )}
      <Pressable style={styles.row} accessibilityRole="button" onPress={() => onMovie(record.movie.id)}>
        <RecordPoster record={record} />
        <View style={styles.grow}>
          <Text style={[styles.title, { fontSize: 17 }]}>{record.movie.title}</Text>
          <Text style={styles.caption}>{record.movie.year ?? t("개봉일 미정")}</Text>
          {record.rating != null && (
            <View style={[styles.row, { gap: 4 }]}>
              <Ionicons name="star" color={colors.accent} size={14} />
              <Text style={styles.label}>{record.rating.toFixed(1)}</Text>
            </View>
          )}
        </View>
      </Pressable>
      {!!record.review && (
        !record.spoiler || revealed
          ? <Text style={[styles.note, { fontSize: 14, lineHeight: 25 }]}>{record.review}</Text>
          : <Action label={t("스포일러가 포함된 리뷰 보기")} onPress={() => setRevealed(true)} />
      )}
      <SafetyActions
        name={record.displayName}
        target={record.review
          ? { targetType: "review", targetUserId: record.userId, targetId: record.id }
          : { targetType: "profile", targetUserId: record.userId }}
      />
    </View>
  );
}

export function ReviewPlaceholders() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const bar = { backgroundColor: colors.subtle, borderRadius: 6, height: 14 };
  return (
    <View accessible accessibilityLabel={t("공개 기록을 불러오는 중")} style={{ gap: 16 }}>
      {[1, 2].map(index => (
        <View key={index} style={styles.card}>
          <View style={styles.row}>
            <View style={[bar, { width: 34, height: 34, borderRadius: 17 }]} />
            <View style={[bar, { width: "38%" }]} />
          </View>
          <View style={styles.row}>
            <View style={[bar, { width: 72, height: 108 }]} />
            <View style={[styles.grow, { gap: 10 }]}>
              <View style={[bar, { width: "85%", height: 17 }]} />
              <View style={[bar, { width: "33%" }]} />
              <View style={[bar, { width: "23%" }]} />
            </View>
          </View>
          <View style={[bar, { width: "90%", marginVertical: 6 }]} />
          <View style={[bar, { width: 56, marginVertical: 11, alignSelf: "flex-end" }]} />
        </View>
      ))}
    </View>
  );
}
