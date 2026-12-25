import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Movie, MovieListResponse } from "@moviemo/types";
import { fetchMovies } from "@moviemo/api-client";
import { useArchive } from "./archive/context";
import { Chip, Poster } from "./archive/components";

interface CatalogQuery {
  term: string;
  page: number;
  genreId?: number;
  acclaimed?: boolean;
}

interface CatalogResult {
  query: CatalogQuery;
  data?: MovieListResponse;
  error?: string;
}

export function useCatalog(origin: string, enabled = true) {
  const [query, setQuery] = useState<CatalogQuery>({ term: "", page: 1 });
  const [result, setResult] = useState<CatalogResult>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await fetchMovies({
          baseUrl: origin, query: query.term.trim(), page: query.page, scope: "korea",
          filters: { genreId: query.genreId, sort: query.acclaimed ? "acclaimed" : undefined },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult({ query, data });
      } catch {
        if (!controller.signal.aborted) setResult({ query, error: "영화 목록을 불러오지 못했어요." });
      }
    }, query.term ? 280 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [origin, enabled, query]);

  function update(changes: Partial<CatalogQuery>) {
    setQuery(previous => ({ ...previous, page: 1, ...changes }));
  }
  return { query, update, result: result?.query === query ? result : undefined };
}

export function SearchBox({ term, onChange }: { term: string; onChange: (value: string) => void }) {
  return (
    <View style={styles.input}>
      <Ionicons name="search" color="#575757" size={19} />
      <TextInput value={term} onChangeText={onChange} maxLength={100} style={styles.field}
        placeholder="영화 제목 검색" placeholderTextColor="#797979" returnKeyType="search" accessibilityLabel="영화 제목 검색" />
      {Boolean(term) && <Pressable accessibilityLabel="검색 지우기" onPress={() => onChange("")} hitSlop={10}>
        <Ionicons name="close-circle" size={20} color="#737373" />
      </Pressable>}
    </View>
  );
}

export function Pager({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  if (total < 2) return null;
  return (
    <View style={styles.pager}>
      {page > 1 && <Chip label="← 이전" onPress={() => onChange(page - 1)} />}
      <Text style={styles.text}>{page} / {total}</Text>
      {page < total && <Chip label="다음 →" onPress={() => onChange(page + 1)} />}
    </View>
  );
}

export function CatalogStatus({ catalog }: { catalog: ReturnType<typeof useCatalog> }) {
  if (!catalog.result) return <ActivityIndicator color="#ff4b21" style={styles.loading} />;
  if (catalog.result.error) return (
    <View style={styles.pager}>
      <Text style={styles.text}>{catalog.result.error}</Text>
      <Chip label="다시 시도" onPress={() => catalog.update({ page: catalog.query.page })} />
    </View>
  );
  if (!catalog.result.data?.data.length) return <Text style={styles.text}>검색 결과가 없어요.</Text>;
  return null;
}

export function MoviePicker({ exclude, onAdd }: { exclude: Set<string>; onAdd: (movie: Movie) => void }) {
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
        <Chip selected={!own} label="전체 영화" onPress={() => { setOwn(false); catalog.update({}); }} />
        <Chip selected={own} label="내 보관함" onPress={() => { setOwn(true); catalog.update({}); }} />
      </View>
      <SearchBox term={term} onChange={value => catalog.update({ term: value })} />
      {!own && <CatalogStatus catalog={catalog} />}
      {own && !items?.length && <Text style={styles.text}>조건에 맞는 영화가 없어요.</Text>}
      {items?.map(movie => (
        <Pressable key={movie.id} style={styles.row} onPress={() => onAdd(movie)}
          disabled={exclude.has(movie.id)} accessibilityRole="button">
          <Poster movie={movie} origin={origin} style={styles.poster} />
          <Text style={styles.title} numberOfLines={2}>{movie.title} · {movie.year ?? "미정"}</Text>
          <Text style={styles.text}>{exclude.has(movie.id) ? "추가됨" : "＋ 추가"}</Text>
        </Pressable>
      ))}
      <Pager page={page} total={total} onChange={next => catalog.update({ page: next })} />
    </View>
  );
}

const styles = StyleSheet.create({
  input: { backgroundColor: "#fff", alignItems: "center", paddingHorizontal: 14, borderRadius: 15, borderWidth: 1, borderColor: "#ddd", flexDirection: "row", gap: 8 },
  field: { flex: 1, color: "#171717", fontSize: 16, minHeight: 48, padding: 0 },
  loading: { margin: 28 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  pager: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 15, paddingVertical: 12 },
  text: { fontSize: 14, color: "#5d5d5d", textAlign: "center", paddingVertical: 9 },
  title: { flex: 1, fontSize: 15, fontWeight: "600", color: "#181818" },
  picker: { gap: 12 },
  poster: { width: 40, height: 58, borderRadius: 6 },
});
