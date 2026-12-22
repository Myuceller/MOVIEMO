import { type ReactNode, useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../auth";
import { useArchive } from "./context";
import { Action, ArchiveRow, Chip, Empty, LoadNotice, uiStyles } from "./components";
import { collectionRows, matchesQuery, sortLabels, type SortOrder } from "./model";

const filters = {
  all: "본 영화",
  repeat: "다시 본 영화",
  watchlist: "찜한 영화",
};

type Filter = keyof typeof filters;

export function CollectionScreen({ renderTools }: { renderTools?: ReactNode }) {
  const { session, openLogin } = useAuth();
  const { origin, archive, error, ready, loading, refresh, openMovie } = useArchive();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<SortOrder>("watched");
  const showWatchlist = filter === "watchlist";
  const rows = useMemo(() => collectionRows(archive, order, showWatchlist), [archive, order, showWatchlist]);
  const visible = useMemo(() => rows.filter(row => {
    if (filter === "repeat" && row.entries.length < 2) return false;
    return matchesQuery(row.movie, row.entries, query);
  }), [rows, query, filter]);
  const count = useMemo(() => {
    const movieIds = new Set(archive.logs.map(log => log.movieId));
    return { movies: movieIds.size, logs: archive.logs.length, saved: archive.watchlist.length };
  }, [archive]);
  const emptyText = query.trim() ? "검색 결과가 없어요." : filters[filter] + "가 없어요.";

  return (
    <FlatList
      style={uiStyles.page}
      contentContainerStyle={styles.content}
      data={visible}
      keyExtractor={row => row.movie.id}
      initialNumToRender={8}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshing={ready && loading}
      onRefresh={session ? refresh : undefined}
      ListHeaderComponent={(
        <View style={styles.header}>
          <Text style={uiStyles.title}>컬렉션</Text>
          {ready && (
            <View style={styles.strip}>
              <View style={styles.metric}>
                <Text style={styles.number}>{count.movies}</Text>
                <Text style={styles.label}>본 영화</Text>
              </View>
              <View style={styles.metric}>
                <Text style={styles.number}>{count.logs}</Text>
                <Text style={styles.label}>관람 횟수</Text>
              </View>
              <View style={styles.metric}>
                <Text style={styles.number}>{count.saved}</Text>
                <Text style={styles.label}>찜한 영화</Text>
              </View>
            </View>
          )}
          {renderTools}
          {(!ready || error) && <LoadNotice loading={loading} error={error} refresh={refresh} />}
          {!session && !loading && (
            <>
              <Empty>로그인하고 내 영화와 찜 목록을 확인해 보세요.</Empty>
              <Action label="로그인" onPress={openLogin} />
            </>
          )}
          {ready && (
            <>
              <View style={uiStyles.wrap}>
                {(Object.keys(filters) as Filter[]).map(key => (
                  <Chip key={key} label={filters[key]} selected={filter === key} onPress={() => setFilter(key)} />
                ))}
              </View>
              <TextInput
                value={query}
                onChangeText={setQuery}
                accessibilityLabel="영화 기록 검색"
                placeholder="영화 제목, 장르, 감상 검색"
                placeholderTextColor="#737373"
                clearButtonMode="while-editing"
                returnKeyType="search"
                style={uiStyles.input}
              />
              {!showWatchlist && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.order}>
                  {(Object.keys(sortLabels) as SortOrder[]).map(key => (
                    <Chip key={key} label={sortLabels[key]} selected={order === key} onPress={() => setOrder(key)} />
                  ))}
                </ScrollView>
              )}
              <Text style={uiStyles.muted}>전체 {visible.length}편</Text>
            </>
          )}
        </View>
      )}
      ListEmptyComponent={ready ? <Empty>{emptyText}</Empty> : undefined}
      renderItem={({ item }) => (
        <ArchiveRow
          origin={origin}
          movie={item.movie}
          log={item.log}
          views={item.entries.length}
          onPress={() => openMovie(item.movie, item.log)}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 18, paddingBottom: 54 },
  header: { gap: 16, marginBottom: 4 },
  strip: { backgroundColor: "#161616", borderRadius: 20, paddingVertical: 22, flexDirection: "row" },
  metric: { flex: 1, alignItems: "center", gap: 7 },
  number: { fontSize: 25, color: "white", fontWeight: "800", letterSpacing: -0.8 },
  label: { fontSize: 12, color: "#ddd", fontWeight: "600" },
  order: { flexDirection: "row", gap: 7 },
});
