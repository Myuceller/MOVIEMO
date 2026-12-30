import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { useState, type ReactNode } from "react";
import {
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Text } from "../typography";
import { FeedbackButton } from "../press-feedback";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ArchiveLog, Movie } from "@moviemo/types";
import { getPosterUri } from "./poster-sources";

export const accent = "#ff4b21";

export function Poster({ movie, origin, style, onReady, onError }: {
  movie: Pick<Movie, "poster" | "title">;
  origin: string;
  style?: StyleProp<ViewStyle>;
  onReady?: () => void;
  onError?: () => void;
}) {
  const styles = useStyles();
  const [failedUri, setFailedUri] = useState<string>();
  const uri = getPosterUri(movie.poster, origin);
  return (
    <View style={[styles.poster, style]}>
      {uri && uri !== failedUri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          fadeDuration={onReady ? 0 : undefined}
          onLoad={onReady}
          onError={onError ?? (() => setFailedUri(uri))}
        />
      ) : (
        <Text onLayout={onReady} numberOfLines={3} style={styles.fallback}>{movie.title}</Text>
      )}
    </View>
  );
}

export function Chip({ label, selected, onPress }: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <FeedbackButton
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      <Text style={[styles.chipText, selected && styles.white]}>{label}</Text>
    </FeedbackButton>
  );
}

export function AddMovieButton({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  return (
    <FeedbackButton accessibilityRole="button" accessibilityLabel={t("영화 추가하기")} onPress={onPress}
      style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
      <Ionicons name="add" size={21} color={colors.onAction} />
      <Text style={[styles.addLabel, { color: colors.onAction }]}>{t("영화 추가하기")}</Text>
    </FeedbackButton>
  );
}

export function Action({ label, onPress, disabled, secondary }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  const styles = useStyles();
  return (
    <FeedbackButton
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [styles.action, secondary && styles.secondary, (pressed || disabled) && styles.pressed]}
    >
      <Text style={[styles.actionText, secondary && styles.dark]}>{label}</Text>
    </FeedbackButton>
  );
}

export function SkeletonBlock({ style }: { style: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.placeholder, style]} />;
}

export function LoadNotice({ error, refresh, loading, children }: {
  error: string | null;
  refresh: () => Promise<void>;
  loading: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const uiStyles = useUiStyles();
  if (loading) {
    return (
      <View accessible accessibilityRole="progressbar" accessibilityLabel={t("기록 불러오는 중")} accessibilityState={{ busy: true }}>
        {children ?? <View style={styles.progress}><View style={styles.progressFill} /></View>}
      </View>
    );
  }
  if (!error) return null;
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={uiStyles.error}>{t(error)}</Text>
      <Action secondary label={t("최신 기록 불러오기")} onPress={() => void refresh()} />
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.empty}>{children}</Text>;
}

export function ArchiveRow({ origin, movie, log, onPress, views }: {
  origin: string;
  movie: Movie;
  log?: ArchiveLog;
  views?: number;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors } = useAppearance();
  return (
    <FeedbackButton
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Poster movie={movie} origin={origin} />
      <View style={styles.rowContent}>
        <Text style={uiStyles.subheading} numberOfLines={2}>{movie.title}</Text>
        <Text style={uiStyles.muted}>
          {log ? log.watchedOn || t("관람일 미정") : [movie.year, ...movie.genres.map(genre => t(genre))].filter(Boolean).join(" · ")}
          {views && views > 1 ? "   ·   " + t("{count}회 관람", { count: views }) : null}
        </Text>
        {log && <Text style={styles.rating}>{log.rating == null ? t("미평가") : "★ " + log.rating.toFixed(1)}</Text>}
        {!!log?.review && <Text numberOfLines={2} style={styles.review}>{log.spoiler ? t("스포일러가 포함된 감상") : log.review}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </FeedbackButton>
  );
}

export const useUiStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 18, paddingBottom: 54, gap: 16 },
  title: { fontSize: 29, fontWeight: "900", letterSpacing: -1.1, color: colors.text },
  heading: { fontSize: 20, fontWeight: "800", letterSpacing: -0.5, color: colors.text },
  subheading: { fontSize: 16, fontWeight: "700", color: colors.text, lineHeight: 22 },
  muted: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  error: { fontSize: 14, color: colors.error, lineHeight: 21 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7, alignItems: "center" },
  input: {
    paddingHorizontal: 14, paddingVertical: 12, borderColor: colors.border, borderWidth: 1,
    borderRadius: 14, minHeight: 46, backgroundColor: colors.card, fontSize: 16, color: colors.text,
  },
}));

const useStyles = createThemedStyles(colors => StyleSheet.create({
  poster: {
    width: 64, aspectRatio: 2 / 3, backgroundColor: colors.subtle, overflow: "hidden",
    justifyContent: "center", borderRadius: 8,
  },
  fallback: { color: colors.muted, fontSize: 11, fontWeight: "700", textAlign: "center", padding: 4 },
  row: {
    flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  rowContent: { flex: 1, gap: 4 },
  rating: { color: colors.accentText, fontWeight: "800", fontSize: 14 },
  review: { color: colors.secondary, fontSize: 14, lineHeight: 20 },
  chip: {
    borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
    paddingVertical: 10, paddingHorizontal: 13, minWidth: 38, alignItems: "center",
  },
  chipText: { fontSize: 14, color: colors.secondary, fontWeight: "600" },
  selected: { borderColor: colors.action, backgroundColor: colors.action },
  pressed: { opacity: 0.55 },
  white: { color: colors.onAction },
  dark: { color: colors.text },
  add: { minHeight: 56, borderRadius: 30, backgroundColor: colors.action, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  addLabel: { fontSize: 18, fontWeight: "700" },
  action: { backgroundColor: colors.action, paddingVertical: 14, paddingHorizontal: 20, minHeight: 48, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  actionText: { color: colors.onAction, fontSize: 16, fontWeight: "700", textAlign: "center" },
  secondary: { backgroundColor: colors.subtle },
  placeholder: { backgroundColor: colors.subtle, borderRadius: 6 },
  progress: { height: 2, backgroundColor: colors.subtle },
  progressFill: { height: 2, width: "35%", backgroundColor: accent },
  notice: { gap: 10, paddingVertical: 12 },
  empty: { color: colors.muted, textAlign: "center", fontSize: 15, lineHeight: 23, paddingVertical: 28, paddingHorizontal: 10 },
}));
