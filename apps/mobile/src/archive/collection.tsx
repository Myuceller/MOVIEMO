import { useI18n } from "@moviemo/i18n/client";
import { useIsFocused } from "@react-navigation/native";
import Feather from "@expo/vector-icons/Feather";
import { useMemo, useRef, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { useGuide } from "../onboarding";
import { ScreenHint } from "../onboarding/screen-hint";
import { createThemedStyles, useAppearance } from "../appearance";
import { ArchiveEmpty, ArchiveHeading } from "./archive-heading";
import { CollectionControls, CollectionTabs, type CollectionFilters } from "./collection-controls";
import { collectionPage, countRecordedMovies, type CollectionPageRow } from "./collection-page";
import { CollectionRecord, CollectionRowsPlaceholder } from "./collection-record";
import { Empty, LoadNotice, SkeletonBlock, useUiStyles } from "./components";
import { useArchive } from "./context";
import { collectionRows, matchesQuery } from "./model";

function CollectionPagination({ page, onChange }: {
  page: ReturnType<typeof collectionPage>;
  onChange: (number: number) => void;
}) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  const { currentPage, totalPages, pageNumbers } = page;
  if (totalPages < 2) return null;
  const first = currentPage === 1;
  const last = currentPage === totalPages;
  return (
    <View style={styles.pagination}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("이전 페이지")} disabled={first}
        onPress={() => onChange(currentPage - 1)} style={[styles.pageButton, first && styles.disabled]}>
        <Feather name="chevron-left" size={18} color={colors.secondary} />
      </Pressable>
      {pageNumbers.map(number => {
        const selected = currentPage === number;
        return (
          <Pressable key={number} accessibilityRole="button" accessibilityState={{ selected }}
            accessibilityLabel={t("{page} 페이지", { page: number })} onPress={() => onChange(number)}
            style={[styles.pageButton, selected && styles.selectedPage]}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.pageNumber, selected && styles.selectedNumber]}>
              {number}
            </Text>
          </Pressable>
        );
      })}
      <Pressable accessibilityRole="button" accessibilityLabel={t("다음 페이지")} disabled={last}
        onPress={() => onChange(currentPage + 1)} style={[styles.pageButton, last && styles.disabled]}>
        <Feather name="chevron-right" size={18} color={colors.secondary} />
      </Pressable>
    </View>
  );
}

function AddMovieButton({ highlighted, onPress }: { highlighted?: boolean; onPress: () => void }) {
  const { t } = useI18n();
  const { colors } = useAppearance();
  const styles = useStyles();
  const color = highlighted ? "#141414" : colors.onAction;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("영화 추가하기")} onPress={onPress}
      style={({ pressed }) => [styles.add, !highlighted && styles.primary, pressed && styles.pressed]}>
      <Feather name="plus" size={21} color={color} />
      <Text style={[styles.addLabel, { color }]}>{t("영화 추가하기")}</Text>
    </Pressable>
  );
}

export function CollectionScreen({ profileName, onAddMovie, onOpenLists, onOpenTiers, filter = "all", onShowAll }: {
  profileName?: string;
  filter?: "all" | "reviews";
  onShowAll: () => void;
  onAddMovie?: () => void;
  onOpenLists: () => void;
  onOpenTiers: () => void;
}) {
  const { t } = useI18n();
  const uiStyles = useUiStyles();
  const styles = useStyles();
  const { archive, error, ready, loading, refresh, dialogVisible } = useArchive();
  const { pendingHints, dismissHint, isGuideVisible } = useGuide();
  const focused = useIsFocused();
  const showHint = focused && !!onAddMovie && pendingHints.collection && !isGuideVisible && !dialogVisible;

  const [filters, setFilters] = useState<CollectionFilters>({
    order: "watched", repeatOnly: false, query: "", pageSize: 10,
  });
  const [pageNumber, setPageNumber] = useState(1);
  const [expandedId, setExpandedId] = useState<string>();
  const list = useRef<FlatList<CollectionPageRow>>(null);
  const resultsOffset = useRef(0);
  const { order, query, pageSize, repeatOnly } = filters;
  const rows = useMemo(() => ready ? collectionRows(archive, order, false, filter) : [], [ready, archive, order, filter]);
  const totalMovies = useMemo(() => countRecordedMovies(archive.logs), [archive.logs]);
  const repeatCount = useMemo(() => rows.filter(row => row.entries.length > 1).length, [rows]);
  const visible = useMemo(() => rows.filter(row => {
    if (repeatOnly && row.entries.length < 2) return false;
    return matchesQuery(row.movie, row.entries, query, t);
  }), [rows, query, repeatOnly, t]);
  const page = useMemo(() => collectionPage(visible, order, pageNumber, pageSize), [visible, order, pageNumber, pageSize]);

  function closeHint() {
    dismissHint("collection");
  }

  function startAddingMovie() {
    closeHint();
    onAddMovie?.();
  }

  function changeFilters(next: CollectionFilters) {
    setFilters(next);
    setPageNumber(1);
    setExpandedId(undefined);
  }

  function changePage(next: number) {
    setPageNumber(next);
    setExpandedId(undefined);
    list.current?.scrollToOffset({ offset: resultsOffset.current, animated: true });
  }

  function renderEmpty() {
    if (!ready) return undefined;
    if (rows.length === 0) {
      if (filter === "reviews") return <Empty>{t("아직 작성한 리뷰가 없어요.")}</Empty>;
      return (
        <View style={styles.empty}>
          <ArchiveEmpty title={t("아직 비어 있는 컬렉션")} description={t("첫 영화에 별점을 남겨보세요.")} />
        </View>
      );
    }
    return <Empty>{query.trim() ? t("제목이나 감상에 일치하는 기록이 없어요.") : t("아직 다시 본 영화가 없어요.")}</Empty>;
  }

  const collectionList = (
    <FlatList
      ref={list}
      style={uiStyles.page}
      contentContainerStyle={styles.content}
      data={page.rows}
      keyExtractor={row => row.movie.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshing={ready && loading}
      onRefresh={refresh}
      ListHeaderComponent={(
        <View>
          <ArchiveHeading label={"03 / COLLECTED BY " + (profileName?.toUpperCase() || t("나의 계정"))}
            title={t("나의 영화")} emphasis={t("컬렉션.")}
            description={ready
              ? t("좋아하는 만큼, 나만의 순서로. {count}편의 취향이 모였어요.", { count: totalMovies })
              : t("좋아하는 만큼, 나만의 순서로. …편의 취향이 모였어요.")}>
            {onAddMovie && (
              <View style={showHint && styles.hidden}>
                <AddMovieButton onPress={onAddMovie} />
              </View>
            )}
          </ArchiveHeading>
          <CollectionTabs onOpenLists={onOpenLists} onOpenTiers={onOpenTiers} />
          {filter === "reviews" && (
            <View style={styles.reviewBanner}>
              <Text style={styles.reviewTitle}>{t("작성한 리뷰")}</Text>
              <Pressable accessibilityRole="button" onPress={onShowAll} style={styles.clearReviews}>
                <Text style={styles.pageNumber}>{t("전체 기록 보기")}</Text>
              </Pressable>
            </View>
          )}
          {(ready || loading) && (
            <View pointerEvents={ready ? "auto" : "none"} accessibilityElementsHidden={!ready}
              importantForAccessibility={ready ? "auto" : "no-hide-descendants"}>
              <CollectionControls filters={filters} repeatCount={repeatCount} onChange={changeFilters} />
            </View>
          )}
          {(!ready || error) && (
            <LoadNotice loading={!ready && loading} error={error} refresh={refresh}>
              <SkeletonBlock style={{ width: "60%", marginTop: 24, height: 23, marginBottom: 4 }} />
              <CollectionRowsPlaceholder grouped={order === "watched" || order === "recorded"} />
            </LoadNotice>
          )}
          {ready && (
            <View onLayout={event => { resultsOffset.current = event.nativeEvent.layout.y; }}>
              <Text accessibilityLiveRegion="polite" style={styles.resultCount}>
                {visible.length > 0
                  ? t("전체 {total, number}편 중 {first}–{last}편 · {page} / {pages} 페이지", {
                      total: visible.length,
                      first: page.start + 1,
                      last: page.start + page.rows.length,
                      page: page.currentPage,
                      pages: page.totalPages,
                    })
                  : t("전체 {itemCount}편", { itemCount: 0 })}
              </Text>
              {visible.length > 0 && !page.rows[0].heading && <View style={styles.rule} />}
            </View>
          )}
        </View>
      )}
      ListEmptyComponent={renderEmpty()}
      ListFooterComponent={<CollectionPagination page={page} onChange={changePage} />}
      renderItem={({ item }) => (
        <CollectionRecord item={item} expanded={expandedId === item.movie.id}
          onToggle={() => setExpandedId(expandedId === item.movie.id ? undefined : item.movie.id)} />
      )}
    />
  );

  if (!showHint) return collectionList;
  return (
    <>
      {collectionList}
      <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={closeHint}>
        <ScreenHint name="collection" onClose={closeHint}>
          <AddMovieButton highlighted onPress={startAddingMovie} />
        </ScreenHint>
      </Modal>
    </>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  add: { minHeight: 56, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  primary: { marginTop: 18, borderRadius: 30, backgroundColor: colors.action },
  addLabel: { fontSize: 18, fontWeight: "700" },
  hidden: { opacity: 0 },
  pressed: { opacity: 0.7 },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 17, paddingBottom: 108 },
  resultCount: { paddingHorizontal: 2, paddingTop: 24, marginBottom: 4, fontSize: 14, lineHeight: 23, color: colors.muted },
  rule: { marginTop: 14, borderTopColor: colors.text, borderTopWidth: 2 },
  empty: { marginTop: 19 },
  reviewBanner: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
    marginTop: 15, backgroundColor: colors.subtle, borderRadius: 14, paddingHorizontal: 14 },
  reviewTitle: { fontSize: 15, color: colors.text, fontWeight: "700" },
  clearReviews: { minHeight: 44, justifyContent: "center" },
  pagination: { flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center", marginTop: 28 },
  pageButton: { flex: 1, maxWidth: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: colors.subtle },
  pageNumber: { color: colors.secondary, fontSize: 14 },
  selectedPage: { backgroundColor: colors.action },
  selectedNumber: { color: colors.onAction },
  disabled: { opacity: 0.35 },
}));
