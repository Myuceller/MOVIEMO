import { defineMessage } from "@moviemo/i18n";
import { describeSharedCounts } from "@moviemo/domain/social-taste";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState, type ReactNode } from "react";
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./typography";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Movie } from "@moviemo/types";
import { createThemedStyles, useAppearance } from "./appearance";
import { Chip, Poster, SkeletonBlock } from "./archive/components";
import { Avatar } from "./social/avatar";
import { useSocialRefresh } from "./social/requests";
import {
  fetchFilmography, searchMembersAndMovies, type Person, type SearchCategory, type SearchGroup, type SearchResponse,
} from "./member-search-api";
import { getHttpsUrl } from "./movie-detail/watch-providers";
import { AlertHost } from "./app-alert";

interface MemberSearchProps {
  origin: string;
  token: string;
  query: string;
  onRecord: (movie: Movie) => void;
  onDetails: (id: string) => void;
  onProfile?: (id: string) => void;
  onMovieSearch: () => void;
  initialCategory?: SearchCategory;
  onCategory?: (category: SearchCategory) => void;
}

const categories = [
  { id: "all", label: defineMessage("전체") }, { id: "movie", label: defineMessage("영화") },
  { id: "person", label: defineMessage("인물") }, { id: "user", label: defineMessage("유저") },
] as const;

type PanelProps = Omit<MemberSearchProps, "query" | "onMovieSearch"> & {
  onClose: () => void;
  onMovieSearch: (query: string) => void;
};

export function MemberSearchPanel({ onClose, onMovieSearch, ...props }: PanelProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const [input, setInput] = useState("");
  const { revision } = useSocialRefresh();
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState<SearchCategory>("all");
  const query = input.trim();
  useEffect(() => {
    if (!query) return;
    const timeout = setTimeout(() => setTerm(query), 300);
    return () => clearTimeout(timeout);
  }, [query]);
  return (
    <View style={styles.panel} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <View style={styles.row}>
        <TextInput autoFocus maxLength={60} returnKeyType="search" clearButtonMode="while-editing"
          accessibilityLabel={t("영화, 인물, 유저 검색")} style={styles.search} value={input}
          placeholder={t("영화, 인물, 유저 검색")} placeholderTextColor={colors.muted}
          onChangeText={setInput} onSubmitEditing={() => setTerm(query)} />
        <Chip onPress={onClose} label={t("닫기")} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <MemberSearch {...props} key={revision + "/" + query} query={term === query ? query : ""}
          initialCategory={category} onCategory={setCategory} onMovieSearch={() => onMovieSearch(query)} />
      </ScrollView>
    </View>
  );
}

export function MemberSearch({
  origin, token, query, onDetails, onRecord, onProfile, onMovieSearch, initialCategory, onCategory,
}: MemberSearchProps) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const [person, setPerson] = useState<Person>();
  const [category, setCategory] = useState<SearchCategory>(initialCategory ?? "all");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<SearchResponse | null>();
  // 첫 페이지에 받은 세 묶음은 탭 전환 때 재사용한다. 다음 페이지는 선택한 묶음만 요청한다.
  const requestCategory = page === 1 ? "all" : category;
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const { signal } = controller;
    void searchMembersAndMovies(origin, token, query, requestCategory, page, signal).then(result => {
      if (!signal.aborted) setResponse(result);
    }).catch(() => {
      if (!signal.aborted) setResponse(null);
    });
    return () => controller.abort();
  }, [origin, token, query, requestCategory, page, attempt, locale]);

  function selectTab(next: SearchCategory) {
    onCategory?.(next);
    setCategory(next);
    if (page !== 1) goToPage(1);
  }
  function goToPage(next: number) {
    setResponse(undefined);
    setPage(next);
  }
  function retry() {
    setResponse(undefined);
    setAttempt(count => count + 1);
  }

  function section<Item>(
    id: SearchCategory, group: SearchGroup<Item> | null | undefined, render: (item: Item) => ReactNode,
  ) {
    if (!group || (category !== "all" && category !== id)) return null;
    const preview = category === "all";
    const items = preview ? group.items.slice(0, 3) : group.items;
    const label = categories.find(item => item.id === id)?.label;
    return (
      <View style={styles.section}>
        <View style={styles.row}>
          <Text accessibilityRole="header" style={[styles.title, styles.flex]}>{label && t(label)}{group.total !== null && " · " + group.total}</Text>
          {preview && (group.hasNext || group.items.length > items.length) && <Chip label={t("더 보기")} onPress={() => selectTab(id)} />}
        </View>
        {group.error && <Chip label={t("불러오지 못했어요 · 다시 시도")} onPress={retry} />}
        {!group.error && !items.length && <Text style={styles.body}>{t("검색 결과가 없어요.")}</Text>}
        {items.map(render)}
        {!preview && (page > 1 || group.hasNext) && (
          <View style={styles.row}>
            {page > 1 && <Chip label={t("← 이전")} onPress={() => goToPage(page - 1)} />}
            <Text style={styles.body}>{t("{page} 페이지", { page })}</Text>
            {group.hasNext && <Chip label={t("다음 →")} onPress={() => goToPage(page + 1)} />}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.row}>
        {categories.map(item => (item.id !== "user" || onProfile) && (
          <Chip key={item.id} label={t(item.label)} selected={item.id === category} onPress={() => selectTab(item.id)} />
        ))}
      </View>
      {!!query && response === undefined && <SearchPlaceholders category={category} />}
      {response === null && (
        <View style={styles.section}>
          <Text style={styles.body}>{t("통합 검색을 불러오지 못했어요.")}</Text>
          <Chip label={t("다시 시도")} onPress={retry} />
          <Chip label={t("영화만 검색하기")} onPress={onMovieSearch} />
        </View>
      )}
      {section("movie", response?.movies, movie => (
        <Pressable key={movie.id} accessibilityRole="button" style={styles.item} onPress={() => onRecord(movie)}>
          <Poster movie={movie} origin={origin} />
          <View style={styles.flex}>
            <Text style={styles.name}>{movie.title}</Text>
            <Text style={styles.body}>{movie.year ?? t("개봉 연도 미정")} · {movie.genres.map(genre => t(genre)).join(" / ")}</Text>
          </View>
        </Pressable>
      ))}
      {section("person", response?.people, item => (
        <Pressable key={item.id} accessibilityRole="button" style={styles.item} onPress={() => setPerson(item)}>
          <Portrait uri={item.photo} name={item.name} />
          <View style={styles.flex}>
            <Text style={styles.name}>{item.name} · {item.department}</Text>
            <Text style={styles.body}>{item.knownFor.join(" · ") || t("출연작 보기")}</Text>
          </View>
        </Pressable>
      ))}
      {onProfile && section("user", response?.users, user => (
        <Pressable key={user.id} accessibilityRole="button" style={styles.item} onPress={() => onProfile(user.id)}>
          <Avatar size={40} name={user.displayName} uri={user.avatarUrl} titleId={user.equippedTitle} animate={false} />
          <View style={styles.flex}>
            <Text style={styles.name}>{user.displayName}</Text>
            <Text style={styles.body}>
              {user.canViewCollection ? describeSharedCounts(user, t) : t("비공개 컬렉션")}
            </Text>
          </View>
        </Pressable>
      ))}
      {person && <Filmography origin={origin} person={person} onClose={() => setPerson(undefined)} onDetails={onDetails} />}
    </View>
  );
}

export function SearchPlaceholders({ category = "all", films = false }: { category?: SearchCategory; films?: boolean }) {
  const { t } = useI18n();
  const styles = useStyles();
  const portrait = category === "person" || category === "user";
  return (
    <View accessible accessibilityLabel={films ? t("출연작 불러오는 중") : t("통합 검색 중")} style={styles.section}>
      {!films && <SkeletonBlock style={{ width: 110, height: 26 }} />}
      {[1, 2, 3].map(index => (
        <View key={index} style={styles.item}>
          <SkeletonBlock style={portrait ? styles.photo : { width: 64, aspectRatio: 2 / 3, borderRadius: 8 }} />
          <View style={styles.flex}>
            <SkeletonBlock style={{ width: "70%", height: 20 }} />
            <SkeletonBlock style={{ width: "48%", height: 16 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Portrait({ uri, name }: { uri: string | null; name: string }) {
  const styles = useStyles();
  const url = getHttpsUrl(uri);
  if (url) return <Image source={{ uri: url }} style={styles.photo} />;
  return <View style={styles.photo}><Text style={styles.name}>{Array.from(name)[0]}</Text></View>;
}

interface FilmographyProps {
  origin: string;
  person: Person;
  onClose: () => void;
  onDetails: (id: string) => void;
}

function Filmography({ origin, person, onClose, onDetails }: FilmographyProps) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const [attempt, setAttempt] = useState(0);
  const [films, setFilms] = useState<(Movie & { character: string })[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    void fetchFilmography(origin, person.id, controller.signal).then(result => {
      if (!controller.signal.aborted) setFilms(result.data.movies);
    }).catch(() => {
      if (!controller.signal.aborted) setFilms(null);
    });
    return () => controller.abort();
  }, [origin, person.id, attempt, locale]);

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modal}>
        <View style={styles.item}>
          <Portrait name={person.name} uri={person.photo} />
          <Text style={[styles.title, styles.flex]}>{t("{name} 출연작", { name: person.name })}</Text>
          <Chip label={t("닫기")} onPress={onClose} />
        </View>
        {films === undefined && <SearchPlaceholders films />}
        {films === null && <Chip label={t("출연작 다시 불러오기")} onPress={() => {
          setFilms(undefined);
          setAttempt(count => count + 1);
        }} />}
        {films && (
          <FlatList data={films} keyExtractor={film => film.id}
            ListEmptyComponent={<Text style={styles.body}>{t("등록된 출연작이 없어요.")}</Text>}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" style={styles.item} onPress={() => {
                onClose();
                onDetails(item.id);
              }}>
                <Poster movie={item} origin={origin} />
                <View style={styles.flex}>
                  <Text style={styles.name}>{item.title}</Text>
                  <Text style={styles.body}>{item.year ?? t("개봉 연도 미정")}{item.character && " · " + item.character}</Text>
                </View>
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
      <AlertHost />
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  panel: { ...StyleSheet.absoluteFill, backgroundColor: colors.background, padding: 16, gap: 16 },
  search: { flex: 1, minHeight: 46, paddingHorizontal: 16, borderRadius: 24, color: colors.text,
    fontSize: 16, backgroundColor: colors.card },
  modal: { flex: 1, paddingHorizontal: 18, backgroundColor: colors.background, gap: 16 },
  flex: { flex: 1, gap: 4 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  section: { gap: 12, marginBottom: 12 },
  title: { fontSize: 20, color: colors.text, fontWeight: "800" },
  name: { fontSize: 16, color: colors.text, fontWeight: "700" },
  body: { fontSize: 14, color: colors.muted, lineHeight: 21 },
  item: { flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 8 },
  photo: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.tint, alignItems: "center", justifyContent: "center" },
}));
