import type { Locale } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "./appearance";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./typography";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Movie, MovieListResponse } from "@moviemo/types";
import { loadMovies } from "./movie-data";
import { useArchive } from "./archive/context";
import { Chip, Poster } from "./archive/components";

interface CatalogQuery {
  term: string;
  page: number;
  genreId?: number;
  year?: string;
  acclaimed?: boolean;
}

interface CatalogResult {
  query: CatalogQuery;
  region: string;
  locale: Locale;
  data?: MovieListResponse;
  error?: string;
}

export function useCatalog(origin: string, enabled = true) {
  const { locale, region, t } = useI18n();
  const [query, setQuery] = useState<CatalogQuery>({ term: "", page: 1 });
  const [result, setResult] = useState<CatalogResult>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await loadMovies({
          baseUrl: origin, query: query.term.trim(), page: query.page, scope: "korea",
          filters: { year: query.year, genreId: query.genreId, sort: query.acclaimed ? "acclaimed" : undefined },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult({ query, locale, region, data });
      } catch {
        if (!controller.signal.aborted) setResult({ query, locale, region, error: t("영화 목록을 불러오지 못했어요.") });
      }
    }, query.term ? 280 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [origin, enabled, query, locale, region, t]);

  function update(changes: Partial<CatalogQuery>) {
    setQuery(previous => ({ ...previous, page: 1, ...changes }));
  }
  const isCurrent = result?.query === query && result.locale === locale && result.region === region;
  return { query, update, result: isCurrent ? result : undefined };
}

export function SearchBox({ term, onChange }: { term: string; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  return (
    <View style={styles.input}>
      <Ionicons name="search" color={colors.muted} size={19} />
      <TextInput value={term} onChangeText={onChange} maxLength={100} style={styles.field}
        placeholder={t("영화 제목 검색")} placeholderTextColor={colors.muted} returnKeyType="search" accessibilityLabel={t("영화 제목 검색")} />
      {Boolean(term) && <Pressable accessibilityLabel={t("검색 지우기")} onPress={() => onChange("")} hitSlop={10}>
        <Ionicons name="close-circle" size={20} color={colors.muted} />
      </Pressable>}
    </View>
  );
}

export function YearFilter({ year, onChange }: { year?: string; onChange: (year?: string) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [draft, setDraft] = useState(year ?? "");
  function changeYear(text: string) {
    const digits = text.replace(/[^0-9]/g, "").replace(/^0+/, "");
    setDraft(digits);
    if (digits.length === 4) onChange(digits);
    else if (year) onChange(undefined);
  }
  return (
    <View style={styles.year}>
      <TextInput value={draft} onChangeText={changeYear} placeholder={t("개봉 연도")} maxLength={4}
        placeholderTextColor={colors.muted} keyboardType="number-pad" style={styles.yearInput} accessibilityLabel={t("개봉 연도 네 자리")} />
      {!!draft && <Pressable accessibilityLabel={t("연도 지우기")} onPress={() => changeYear("")} hitSlop={8}>
        <Ionicons name="close-circle" size={18} color={colors.muted} />
      </Pressable>}
    </View>
  );
}

export function Pager({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  if (total < 2) return null;
  return (
    <View style={styles.pager}>
      {page > 1 && <Chip label={t("← 이전")} onPress={() => onChange(page - 1)} />}
      <Text style={styles.text}>{page} / {total}</Text>
      {page < total && <Chip label={t("다음 →")} onPress={() => onChange(page + 1)} />}
    </View>
  );
}

export function CatalogStatus({ catalog }: { catalog: ReturnType<typeof useCatalog> }) {
  const { t } = useI18n();
  const styles = useStyles();
  if (!catalog.result) return <ActivityIndicator color="#ff4b21" style={styles.loading} />;
  if (catalog.result.error) return (
    <View style={styles.pager}>
      <Text style={styles.text}>{catalog.result.error}</Text>
      <Chip label={t("다시 시도")} onPress={() => catalog.update({ page: catalog.query.page })} />
    </View>
  );
  if (!catalog.result.data?.data.length) return <Text style={styles.text}>{t("검색 결과가 없어요.")}</Text>;
  return null;
}

export function MoviePicker({ exclude, onAdd }: { exclude: Set<string>; onAdd: (movie: Movie) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { origin, archive } = useArchive();
  const [own, setOwn] = useState(false);
  const catalog = useCatalog(origin, !own);
  const { term, page } = catalog.query;
  const owned = archive.catalog.filter(movie => movie.title.toLowerCase().includes(term.trim().toLowerCase()));
  const items = own ? owned.slice((page - 1) * 10, page * 10) : catalog.result?.data?.data;
  const total = own ? Math.ceil(owned.length / 10) : catalog.result?.data?.pagination.totalPages || 0;
  return (
    <View style={styles.picker}>
      <View style={styles.row}>
        <Chip selected={!own} label={t("전체 영화")} onPress={() => { setOwn(false); catalog.update({}); }} />
        <Chip selected={own} label={t("내 보관함")} onPress={() => { setOwn(true); catalog.update({}); }} />
      </View>
      <SearchBox term={term} onChange={value => catalog.update({ term: value })} />
      {!own && <CatalogStatus catalog={catalog} />}
      {own && !items?.length && <Text style={styles.text}>{t("조건에 맞는 영화가 없어요.")}</Text>}
      {items?.map(movie => (
        <Pressable key={movie.id} style={styles.row} onPress={() => onAdd(movie)}
          disabled={exclude.has(movie.id)} accessibilityRole="button">
          <Poster movie={movie} origin={origin} style={styles.poster} />
          <Text style={styles.title} numberOfLines={2}>{movie.title} · {movie.year ?? t("개봉 연도 미정")}</Text>
          <Text style={styles.text}>{exclude.has(movie.id) ? t("추가됨") : t("＋ 추가")}</Text>
        </Pressable>
      ))}
      <Pager page={page} total={total} onChange={next => catalog.update({ page: next })} />
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  input: { backgroundColor: colors.subtle, alignItems: "center", paddingHorizontal: 18, borderRadius: 26, flexDirection: "row", gap: 8 },
  year: { borderWidth: 1, borderRadius: 24, borderColor: colors.border, backgroundColor: colors.card, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 5 },
  yearInput: { color: colors.text, fontSize: 14, padding: 0, minHeight: 38, minWidth: 60 },
  field: { flex: 1, color: colors.text, fontSize: 16, minHeight: 48, padding: 0 },
  loading: { margin: 28 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  pager: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 15, paddingVertical: 12 },
  text: { fontSize: 14, color: colors.muted, textAlign: "center", paddingVertical: 9 },
  title: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.text },
  picker: { gap: 12 },
  poster: { width: 40, height: 58, borderRadius: 6 },
}));
