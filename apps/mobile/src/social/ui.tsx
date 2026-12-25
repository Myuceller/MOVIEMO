import { createThemedStyles, useAppearance } from "../appearance";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import type { Movie } from "@moviemo/types";

export const useSocialStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 18, gap: 16, paddingBottom: 56, maxWidth: 780, alignSelf: "center", width: "100%" },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 12, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  wrap: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  stack: { gap: 10 },
  grow: { flex: 1, minWidth: 0, gap: 4 },
  heading: { color: colors.text, fontSize: 27, letterSpacing: -1.3, fontWeight: "800" },
  title: { color: colors.text, fontSize: 18, fontWeight: "700", letterSpacing: -0.4 },
  label: { color: colors.text, fontSize: 15, fontWeight: "600" },
  caption: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  note: { color: colors.secondary, fontSize: 15, lineHeight: 23 },
  accent: { color: colors.accent, fontWeight: "700" },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.tint, alignItems: "center", justifyContent: "center" },
  poster: { width: 52, height: 78, borderRadius: 8, backgroundColor: colors.subtle },
  field: { backgroundColor: colors.card, fontSize: 16, color: colors.text, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 14, minHeight: 46 },
  button: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 22, minHeight: 42, justifyContent: "center", alignItems: "center", backgroundColor: colors.subtle, maxWidth: "100%" },
  active: { backgroundColor: colors.action },
  primary: { backgroundColor: "#ff4b21" },
  buttonLabel: { fontWeight: "700", fontSize: 14, color: colors.secondary, textAlign: "center" },
  light: { color: "#fff" },
  dim: { opacity: 0.5 },
  center: { padding: 20, alignItems: "center", gap: 12 },
}));

export function Page({ children }: { children: ReactNode }) {
  const styles = useSocialStyles();
  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  selected?: boolean;
  primary?: boolean;
  disabled?: boolean;
}

export function Action({ label, onPress, selected, primary, disabled }: ButtonProps) {
  const styles = useSocialStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, selected && styles.active, primary && styles.primary,
        (pressed || disabled) && styles.dim,
      ]}
    >
      <Text style={[styles.buttonLabel, (selected || primary) && styles.light]}>{label}</Text>
    </Pressable>
  );
}

interface ChoicesProps<T extends string> {
  labels: Record<T, string>;
  selected: T;
  disabled?: boolean;
  onSelect: (value: T) => void;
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
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const [query, setQuery] = useState(initialQuery);
  function submit() {
    onSearch(query.trim());
  }
  return (
    <View style={styles.row}>
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.field, styles.grow]}
        autoCorrect={false}
        value={query}
        maxLength={60}
        onChangeText={setQuery}
        returnKeyType="search"
        onSubmitEditing={submit}
        clearButtonMode="while-editing"
      />
      <Action label="검색" selected onPress={submit} />
    </View>
  );
}

export function Pager({ page, hasNext, onPage }: {
  page: number;
  hasNext: boolean;
  onPage: (page: number) => void;
}) {
  const styles = useSocialStyles();
  if (!hasNext && page === 1) return null;
  return (
    <View style={styles.row}>
      <Action label="이전" disabled={page === 1} onPress={() => onPage(page - 1)} />
      <Text style={[styles.label, { flex: 1, textAlign: "center" }]}>{page}</Text>
      <Action label="다음" disabled={!hasNext} onPress={() => onPage(page + 1)} />
    </View>
  );
}

export function Avatar({ uri, name }: { uri?: string | null; name: string }) {
  const styles = useSocialStyles();
  if (uri) return <Image source={{ uri }} style={styles.avatar} />;
  return <View style={styles.avatar}><Text style={styles.accent}>{Array.from(name)[0]}</Text></View>;
}

export function MovieRow({ movie, onPress, detail }: {
  movie: Movie;
  onPress: (id: string) => void;
  detail?: string;
}) {
  const styles = useSocialStyles();
  return (
    <Pressable accessibilityRole="button" style={styles.row} onPress={() => onPress(movie.id)}>
      {movie.poster?.startsWith("https://") && (
        <Image style={styles.poster} source={{ uri: movie.poster }} />
      )}
      <View style={styles.grow}>
        <Text style={styles.label}>{movie.title}</Text>
        <Text style={styles.caption}>{[movie.year, ...movie.genres].filter(Boolean).join(" · ")}</Text>
        {!!detail && <Text style={styles.accent}>{detail}</Text>}
      </View>
    </Pressable>
  );
}

export function confirmAction(
  label: string,
  message: string,
  onConfirm: () => void,
  style: "destructive" | "default" = "destructive",
) {
  Alert.alert(label, message, [
    { text: "취소", style: "cancel" },
    { text: label, style, onPress: onConfirm },
  ]);
}

export function Loading() {
  const styles = useSocialStyles();
  return <ActivityIndicator style={styles.center} color="#ff4b21" accessibilityLabel="불러오는 중" />;
}
