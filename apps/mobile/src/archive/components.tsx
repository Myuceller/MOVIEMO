import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ArchiveLog, Movie } from "@moviemo/types";
import { getHttpsUrl } from "../movie-detail/watch-providers";

export const accent = "#ff4b21";

export function Poster({ movie, origin, style, onReady }: {
  movie: Movie;
  origin: string;
  style?: StyleProp<ViewStyle>;
  onReady?: () => void;
}) {
  const [failedUri, setFailedUri] = useState<string>();
  const localPoster = movie.poster && /^\/images\/[\w-]+\.(jpe?g|png|webp)$/.test(movie.poster);
  const uri = localPoster ? origin + movie.poster : getHttpsUrl(movie.poster);
  return (
    <View style={[styles.poster, style]}>
      {uri && uri !== failedUri
        ? <Image onError={() => setFailedUri(uri)} onLoad={onReady} source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        : <Text onLayout={onReady} numberOfLines={3} style={styles.fallback}>{movie.title}</Text>}
    </View>
  );
}

export function Chip({ label, selected, onPress }: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      <Text style={[styles.chipText, selected && styles.white]}>{label}</Text>
    </Pressable>
  );
}

export function Action({ label, onPress, disabled, secondary }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [styles.action, secondary && styles.secondary, (pressed || disabled) && styles.pressed]}
    >
      <Text style={[styles.actionText, secondary && styles.dark]}>{label}</Text>
    </Pressable>
  );
}

export function LoadNotice({ error, refresh, loading }: {
  error: string | null;
  refresh: () => Promise<void>;
  loading: boolean;
}) {
  if (loading) return <ActivityIndicator color={accent} accessibilityLabel="기록 불러오는 중" style={styles.spinner} />;
  if (!error) return null;
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={uiStyles.error}>{error}</Text>
      <Action secondary label="최신 기록 불러오기" onPress={() => void refresh()} />
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <Text style={styles.empty}>{children}</Text>;
}

export function ArchiveRow({ origin, movie, log, onPress, views }: {
  origin: string;
  movie: Movie;
  log?: ArchiveLog;
  views?: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Poster movie={movie} origin={origin} />
      <View style={styles.rowContent}>
        <Text style={uiStyles.subheading} numberOfLines={2}>{movie.title}</Text>
        <Text style={uiStyles.muted}>
          {log ? log.watchedOn || "관람일 미정" : [movie.year, ...movie.genres].filter(Boolean).join(" · ")}
          {views && views > 1 ? "   ·   " + views + "회 관람" : null}
        </Text>
        {log && <Text style={styles.rating}>{log.rating == null ? "미평가" : "★ " + log.rating.toFixed(1)}</Text>}
        {!!log?.review && <Text numberOfLines={2} style={styles.review}>{log.spoiler ? "스포일러가 포함된 감상" : log.review}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color="#9e9e9e" />
    </Pressable>
  );
}

export const uiStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#fafafa" },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 18, paddingBottom: 54, gap: 16 },
  title: { fontSize: 29, fontWeight: "900", letterSpacing: -1.1, color: "#161616" },
  heading: { fontSize: 20, fontWeight: "800", letterSpacing: -0.5, color: "#161616" },
  subheading: { fontSize: 16, fontWeight: "700", color: "#161616", lineHeight: 22 },
  muted: { fontSize: 13, color: "#656567", lineHeight: 19 },
  error: { fontSize: 14, color: "#ae3018", lineHeight: 21 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7, alignItems: "center" },
  input: {
    paddingHorizontal: 14, paddingVertical: 12, borderColor: "#dedede", borderWidth: 1,
    borderRadius: 14, minHeight: 46, backgroundColor: "white", fontSize: 16, color: "#161616",
  },
});

const styles = StyleSheet.create({
  poster: {
    width: 64, aspectRatio: 2 / 3, backgroundColor: "#ecebe8", overflow: "hidden",
    justifyContent: "center", borderRadius: 8,
  },
  fallback: { color: "#595959", fontSize: 11, fontWeight: "700", textAlign: "center", padding: 4 },
  row: {
    flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#dadada",
  },
  rowContent: { flex: 1, gap: 4 },
  rating: { color: "#bf3d18", fontWeight: "800", fontSize: 14 },
  review: { color: "#414141", fontSize: 14, lineHeight: 20 },
  chip: {
    borderRadius: 22, borderWidth: 1, borderColor: "#e1e1df", backgroundColor: "#fff",
    paddingVertical: 10, paddingHorizontal: 13, minWidth: 38, alignItems: "center",
  },
  chipText: { fontSize: 14, color: "#424242", fontWeight: "600" },
  selected: { borderColor: "#161616", backgroundColor: "#161616" },
  pressed: { opacity: 0.55 },
  white: { color: "#fff" },
  dark: { color: "#161616" },
  action: { backgroundColor: "#161616", padding: 16, borderRadius: 15, alignItems: "center" },
  actionText: { color: "#fff", fontSize: 16, fontWeight: "700", textAlign: "center" },
  secondary: { backgroundColor: "#efefec" },
  spinner: { paddingVertical: 18 },
  notice: { gap: 10, paddingVertical: 12 },
  empty: { color: "#616161", textAlign: "center", fontSize: 15, lineHeight: 23, paddingVertical: 28, paddingHorizontal: 10 },
});
