import { useI18n } from "@moviemo/i18n/client";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "./typography";
import { TMDB_MOVIE_GENRES } from "@moviemo/domain";
import type { Movie, TierListRank } from "@moviemo/types";
import { createThemedStyles } from "./appearance";
import { useArchive } from "./archive";
import { Chip, Poster, useUiStyles } from "./archive/components";
import { CatalogStatus, Pager, SearchBox, useCatalog, YearFilter } from "./catalog";
import { filterCandidates, watchedCandidates, type CandidateOrder } from "./list-candidates";
import type { BoardEntry } from "./list-model";

interface ListPickerProps {
  ranks?: TierListRank[];
  items: BoardEntry[];
  onAdd: (movies: Movie[], rankId: string | null) => void;
  onRemove: (movieId: string) => void;
}

const watchedPageSize = 10;

export function ListPicker({ ranks, items, onAdd, onRemove }: ListPickerProps) {
  const { t } = useI18n();
  const { archive, origin } = useArchive();
  const styles = useStyles();
  const ui = useUiStyles();
  const [watched, setWatched] = useState(archive.logs.length > 0);
  const [order, setOrder] = useState<CandidateOrder>("watched-desc");
  const [genre, setGenre] = useState<string>();
  const [rankId, setRankId] = useState<string | null>(null);
  const targetRank = ranks?.find(rank => rank.id === rankId)?.id ?? null;
  const catalog = useCatalog(origin, !watched);
  const { term, page, year } = catalog.query;
  const candidates = useMemo(() => watchedCandidates(archive, order), [archive, order]);
  const genres = useMemo(() => {
    if (!watched) return TMDB_MOVIE_GENRES.map(item => item.name);
    return [...new Set(candidates.flatMap(({ movie }) => movie.genres.map(name => name.trim())))].filter(Boolean).sort();
  }, [candidates, watched]);
  const matches = useMemo(() => filterCandidates(candidates, term, year, genre), [candidates, term, year, genre]);
  const selected = useMemo(() => new Set(items.map(item => item.movie.id)), [items]);
  const watchedPages = Math.max(1, Math.ceil(matches.length / watchedPageSize));
  const currentPage = watched ? Math.min(page, watchedPages) : page;
  const start = (currentPage - 1) * watchedPageSize;
  const results = watched
    ? matches.slice(start, start + watchedPageSize)
    : (catalog.result?.data?.data ?? []).map(movie => ({ movie, log: undefined }));
  const totalPages = watched ? watchedPages : catalog.result?.data?.pagination.totalPages ?? 0;
  const selectable = (watched && !ranks ? matches : results).filter(row => !selected.has(row.movie.id));

  function switchSource(next: boolean) {
    if (watched === next) return;
    setWatched(next);
    setGenre(undefined);
    catalog.update({ term: "", year: undefined, genreId: undefined });
  }

  function changeOrder(value: CandidateOrder) {
    setOrder(value);
    catalog.update({});
  }

  function changeGenre(value?: string) {
    setGenre(value);
    catalog.update({ genreId: watched ? undefined : TMDB_MOVIE_GENRES.find(item => item.name === value)?.id });
  }

  return (
    <View style={styles.picker}>
      {ranks && (
        <>
          <Text style={ui.subheading}>{t("영화 추가 · {count}편", { count: items.length })}</Text>
          <Text style={ui.muted}>{t("영화를 누르면 선택한 등급에 바로 담겨요.")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.options}>
            <Chip label={t("미분류")} selected={targetRank === null} onPress={() => setRankId(null)} />
            {ranks.map(rank => (
              <Chip key={rank.id} label={rank.name || t("이름 없는 등급")} selected={targetRank === rank.id}
                onPress={() => setRankId(rank.id)} />
            ))}
          </ScrollView>
        </>
      )}
      <View style={ui.wrap}>
        <Chip label={t("내가 본 영화")} selected={watched} onPress={() => switchSource(true)} />
        <Chip label={t("전체 검색")} selected={!watched} onPress={() => switchSource(false)} />
      </View>
      <SearchBox term={term} onChange={text => catalog.update({ term: text })} />
      {watched && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.options}>
          <Chip label={t("관람일순") + (order.startsWith("watched") ? (order === "watched-asc" ? " ↑" : " ↓") : "")}
            selected={order.startsWith("watched")}
            onPress={() => changeOrder(order === "watched-desc" ? "watched-asc" : "watched-desc")} />
          <Chip label={t("내 별점순") + (order.startsWith("rating") ? (order === "rating-asc" ? " ↑" : " ↓") : "")}
            selected={order.startsWith("rating")}
            onPress={() => changeOrder(order === "rating-desc" ? "rating-asc" : "rating-desc")} />
          <Chip label={t("가나다순")} selected={order === "title"} onPress={() => changeOrder("title")} />
          <Chip label={t("최근 기록순")} selected={order === "recorded"} onPress={() => changeOrder("recorded")} />
        </ScrollView>
      )}
      {ranks && (
        <View style={styles.options}>
          <YearFilter key={String(watched)} year={year} onChange={value => catalog.update({ year: value })} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.options}>
            <Chip label={t("모든 장르")} selected={!genre} onPress={() => changeGenre()} />
            {genres.map(name => (
              <Chip key={name} label={t(name)} selected={genre === name} onPress={() => changeGenre(genre === name ? undefined : name)} />
            ))}
          </ScrollView>
        </View>
      )}
      <View style={ui.between}>
        <Text style={ui.muted}>{t("{count}편", { count: watched ? matches.length : results.length })}</Text>
        <Pressable disabled={!selectable.length} accessibilityRole="button" style={styles.bulk}
          onPress={() => onAdd(selectable.map(row => row.movie), targetRank)}>
          <Text style={selectable.length ? styles.bulkText : ui.muted}>
            {watched && !ranks ? t("전체 담기") : t("이 페이지 담기")} · {t("{count}편", { count: selectable.length })}
          </Text>
        </Pressable>
      </View>
      {!watched && <CatalogStatus catalog={catalog} />}
      {watched && !matches.length && <Text style={ui.muted}>{t("조건에 맞는 영화가 없어요.")}</Text>}
      {results.map(({ movie, log }) => {
        const added = selected.has(movie.id);
        return (
          <Pressable key={movie.id} accessibilityRole="button" accessibilityState={{ selected: added }}
            accessibilityLabel={added ? t("{title} 목록에서 제거", { title: movie.title }) : t("{title} 담기", { title: movie.title })}
            style={[styles.movie, added && styles.added]}
            onPress={() => added ? onRemove(movie.id) : onAdd([movie], targetRank)}>
            <Poster origin={origin} movie={movie} style={styles.poster} />
            <View style={styles.details}>
              <Text style={ui.subheading} numberOfLines={2}>{movie.title}</Text>
              <Text style={ui.muted}>
                {log ? (log.watchedOn || t("관람일 미정")) + " · " + (log.rating === null ? t("미평가") : "★ " + log.rating.toFixed(1))
                  : movie.year ?? t("개봉일 미정")}
              </Text>
            </View>
            <Text style={added ? styles.bulkText : ui.muted}>{added ? t("✓ 담김") : t("＋ 담기")}</Text>
          </Pressable>
        );
      })}
      <Pager page={currentPage} total={totalPages} onChange={next => catalog.update({ page: next })} />
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  picker: { gap: 10, paddingVertical: 8 },
  options: { flexDirection: "row", alignItems: "center", gap: 8 },
  bulk: { minHeight: 44, justifyContent: "center" },
  bulkText: { fontWeight: "700", color: colors.accentText },
  movie: { flexDirection: "row", gap: 12, padding: 8, alignItems: "center", borderRadius: 12 },
  added: { backgroundColor: colors.tint },
  details: { flex: 1, gap: 4 },
  poster: { width: 42, borderRadius: 5 },
}));
