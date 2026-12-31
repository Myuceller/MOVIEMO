import { useI18n } from "@moviemo/i18n/client";
import Feather from "@expo/vector-icons/Feather";
import { useMemo, useRef, useState, useEffect } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { createThemedStyles, useAppearance } from "../appearance";
import { ArchiveEmpty, ArchiveHeading } from "./archive-heading";
import { CollectionControls, CollectionTabs, type CollectionFilters } from "./collection-controls";
import { collectionPage, type CollectionPageRow } from "./collection-page";
import { CollectionRecord, CollectionRowsPlaceholder } from "./collection-record";
import { Empty, LoadNotice, SkeletonBlock, useUiStyles } from "./components";
import { useArchive } from "./context";
import { collectionRows, matchesQuery } from "./model";
import { GuideTarget, useGuide } from "../onboarding";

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

export function CollectionScreen({ onAddMovie, onOpenLists, onOpenTiers, filter = "all", onShowAll }: {
  filter?: "all" | "reviews";
  onShowAll: () => void;
  onAddMovie?: () => void;
  onOpenLists: () => void;
  onOpenTiers: () => void;
}) {
  const { t } = useI18n();
  const uiStyles = useUiStyles();
  const styles = useStyles();
  const { archive, error, ready, loading, refresh } = useArchive();
  const [filters, setFilters] = useState<CollectionFilters>({
    order: "watched", repeatOnly: false, query: "", pageSize: 10,
  });
  const [pageNumber, setPageNumber] = useState(1);
  const [expandedId, setExpandedId] = useState<string>();
  const list = useRef<FlatList<CollectionPageRow>>(null);
  const resultsOffset = useRef(0);
  const { order, query, pageSize, repeatOnly } = filters;
  const rows = useMemo(() => ready ? collectionRows(archive, order, false, filter) : [], [ready, archive, order, filter]);
  const repeatCount = useMemo(() => rows.filter(row => row.entries.length > 1).length, [rows]);
  const visible = useMemo(() => rows.filter(row => {
    if (repeatOnly && row.entries.length < 2) return false;
    return matchesQuery(row.movie, row.entries, query, t);
  }), [rows, query, repeatOnly, t]);
  const page = useMemo(() => collectionPage(visible, order, pageNumber, pageSize), [visible, order, pageNumber, pageSize]);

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

  // 안내 중에는 강조할 버튼이 보이는 맨 위에 고정한다.
  const { currentStep } = useGuide();
  useEffect(() => {
    if (currentStep) list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [currentStep]);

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

  return (
    <View style={styles.screen}>
    <FlatList
      ref={list}
      scrollEnabled={!currentStep}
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
          <ArchiveHeading title={t("컬렉션")} />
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
    {onAddMovie && (
      <View style={styles.floating}>
        <GuideTarget step="collection">
          <FeedbackButton accessibilityRole="button" accessibilityLabel={t("영화 추가하기")} onPress={onAddMovie}
            style={styles.floatingButton}>
            <Feather name="plus" size={28} color="#fff" />
          </FeedbackButton>
        </GuideTarget>
      </View>
    )}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  screen: { flex: 1 },
  // 아래 탭 막대 바로 위에 띄운다.
  floating: { position: "absolute", right: 20, bottom: 96 },
  floatingButton: {
    width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.accent, boxShadow: "0 6px 18px #00000033",
  },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 17, paddingBottom: 172 },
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
