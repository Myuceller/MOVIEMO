import { createThemedStyles, useAppearance } from "../appearance";
import { type ReactNode, useMemo, useState } from "react";
import { FlatList, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useArchive } from "./context";
import { ArchiveRow, Chip, Empty, LoadNotice, useUiStyles } from "./components";
import { collectionRows, matchesQuery, sortLabels, type SortOrder } from "./model";

const filters = {
  all: "본 영화",
  repeat: "다시 본 영화",
  watchlist: "찜한 영화",
};

type Filter = keyof typeof filters;

const emptyHints: Record<Filter, string> = {
  all: "발견에서 영화 포스터를 누르고 첫 관람 기록을 남겨 보세요.",
  repeat: "같은 영화에 재관람 기록을 추가하면 여기에 모여요.",
  watchlist: "보고 싶은 영화의 하트를 누르면 여기에 모여요.",
};

export function CollectionScreen({ renderTools }: { renderTools?: ReactNode }) {
  const uiStyles = useUiStyles();
  const styles = useStyles();
  const { colors } = useAppearance();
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
  const emptyText = query.trim() ? "검색 결과가 없어요." : emptyHints[filter];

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
      onRefresh={refresh}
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
                placeholderTextColor={colors.muted}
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

const useStyles = createThemedStyles(colors => StyleSheet.create({
  content: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 18, paddingBottom: 54 },
  header: { gap: 16, marginBottom: 4 },
  strip: { backgroundColor: colors.action, borderRadius: 20, paddingVertical: 22, flexDirection: "row" },
  metric: { flex: 1, alignItems: "center", gap: 7 },
  number: { fontSize: 25, color: "white", fontWeight: "800", letterSpacing: -0.8 },
  label: { fontSize: 12, color: "#e3e3e6", fontWeight: "600" },
  order: { flexDirection: "row", gap: 7 },
}));
