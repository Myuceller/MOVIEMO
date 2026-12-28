import { createThemedStyles } from "./appearance";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useIsFocused, usePreventRemove } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { randomUUID } from "expo-crypto";
import { listVisibilityLabels, type FilmListSummary, type ListVisibility, type Movie, type TierListSummary } from "@moviemo/types";
import { useSocialRefresh } from "./social/requests";
import { useAuth } from "./auth";
import { useArchive } from "./archive";
import { Action, Chip, Poster } from "./archive/components";
import { toArchiveMovie } from "./archive/model";
import { MoviePicker } from "./catalog";
import { ApiError, requestJson } from "./native-api";
import { ListDiscovery, ListExposure } from "./list-discovery";
import { canManageExposure } from "./list-discovery-model";
import { defaultBoard, listContent, makeDraft, makeGuestTier, removeRank, reorder, type BoardDraft, type SavedBoard } from "./list-model";
import type { AppRoutes } from "./navigation";
import { shareImage } from "./share-image";

type Props = NativeStackScreenProps<AppRoutes, "Lists"> & {
  onConnectForTier: (draft: BoardDraft) => void;
};
type Summary = FilmListSummary | TierListSummary;

function failureMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "네트워크 연결을 확인하고 다시 시도해 주세요.";
}

export function ListsScreen(props: Props) {
  const styles = useStyles();
  const { session, openLogin, loading } = useAuth();
  const { saving, ready } = useArchive();
  const { kind, id, discoveryId } = props.route.params;
  const token = session && !session.user.is_anonymous ? session.access_token : undefined;
  if (kind === "lists" && !id) {
    return (
      <SafeAreaView edges={["bottom", "left", "right"]} style={styles.page}>
        <ListDiscovery navigation={props.navigation} discoveryId={discoveryId}>
          <Directory {...props} token={token} />
        </ListDiscovery>
      </SafeAreaView>
    );
  }
  const requiresMember = !id || (id === "new" && kind === "lists");
  if (!token && requiresMember) {
    const collection = kind === "lists" ? "리스트" : "티어표";
    return (
      <SafeAreaView edges={["bottom", "left", "right"]} style={styles.page}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>나만의 {collection} 만들기</Text>
          <Text style={styles.muted}>
            {kind === "tier-lists"
              ? "별점으로 티어표를 만들고 영화와 등급을 바꿔 보세요. 저장하고 공유할 때 계정을 연결해요."
              : "계정을 연결하면 리스트를 만들고 친구와 공유할 수 있어요. 관람 기록과 찜은 지금도 남길 수 있어요."}
          </Text>
          {kind === "tier-lists" && (
            <Action label="계정 없이 티어표 만들기" disabled={!ready || saving}
              onPress={() => props.navigation.push("Lists", { kind, id: "new" })} />
          )}
          <Action secondary={kind === "tier-lists"} label="계정 연결하기" disabled={loading || saving} onPress={openLogin} />
        </ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={styles.page}>
      {id ? <Board key={id} {...props} token={token} /> : <Directory {...props} token={token} />}
    </SafeAreaView>
  );
}

function Directory({ route, navigation, token }: Props & { token?: string }) {
  const styles = useStyles();
  const { kind } = route.params;
  const { origin, archive, ready } = useArchive();
  const [boards, setBoards] = useState<Summary[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const focused = useIsFocused();
  const [creating, setCreating] = useState(false);
  const tiers = kind === "tier-lists";
  const endpoint = tiers ? "/api/tier-lists?summary=1" : "/api/lists?view=summary";

  useEffect(() => {
    if (!focused) return;
    const controller = new AbortController();
    requestJson<Summary[]>(origin, endpoint, token, { signal: controller.signal })
      .then(rows => {
        if (!controller.signal.aborted) {
          setBoards(rows);
          setError("");
        }
      })
      .catch(reason => {
        if (!controller.signal.aborted) {
          setError(failureMessage(reason));
        }
      });
    return () => controller.abort();
  }, [origin, endpoint, token, attempt, focused]);

  async function createDefault() {
    setCreating(true);
    try {
      const board = await requestJson<SavedBoard>(origin, "/api/tier-lists/default", token, {
        method: "POST", body: defaultBoard(archive),
      });
      if (navigation.isFocused()) navigation.push("Lists", { kind, id: board.id });
    } catch (reason) {
      Alert.alert("기본 티어표를 열지 못했어요", failureMessage(reason));
    } finally {
      setCreating(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Action label={tiers ? "새 티어표 만들기" : "새 리스트 만들기"}
        onPress={() => navigation.push("Lists", { kind, id: "new" })} />
      {error ? <>
        <Text style={styles.muted}>{error}</Text>
        <Action secondary label="다시 시도" onPress={() => setAttempt(count => count + 1)} />
      </> : !boards ? <ActivityIndicator color="#ff4b21" /> : <>
        {tiers && !boards.some(row => "isDefault" in row && row.isDefault) &&
          <Action secondary disabled={!ready || creating} label="내 별점으로 기본 티어표 만들기" onPress={createDefault} />}
        {!boards.length && <Text style={styles.muted}>아직 만든 {tiers ? "티어표가" : "리스트가"} 없어요.</Text>}
        {boards.map(board => (
          <Pressable key={board.id} accessibilityRole="button" style={styles.card}
            onPress={() => navigation.push("Lists", { kind, id: board.id })}>
            <Text style={styles.heading}>{board.title}</Text>
            <Text style={styles.muted}>{listVisibilityLabels[board.visibility]} · {"movieCount" in board ? board.movieCount : board.itemCount}편</Text>
          </Pressable>
        ))}
      </>}
    </ScrollView>
  );
}

function Board({ route, navigation, token, onConnectForTier }: Props & { token?: string }) {
  const styles = useStyles();
  const { origin, archive } = useArchive();
  const { session } = useAuth();
  const { kind, id } = route.params;
  const isNew = id === "new";
  const tiers = kind === "tier-lists";
  const root = "/api/" + kind;
  const endpoint = isNew ? root : root + "/" + encodeURIComponent(id ?? "");
  const { revision: socialRevision } = useSocialRefresh();
  const [loaded, setLoaded] = useState<{ board: SavedBoard; socialRevision: number }>();
  // 회원 차단 뒤 타인의 공유 내용은 재확인한다. 내가 편집 중인 초안은 유지한다.
  const ownBoard = session && session.user.id === loaded?.board.ownerId;
  const board = ownBoard || loaded?.socialRevision === socialRevision ? loaded?.board : undefined;
  const guestEditing = !token && tiers && isNew;
  const resumedTier = isNew && tiers ? route.params.guestTier : undefined;
  const [draft, setDraft] = useState<BoardDraft>(() => {
    if (resumedTier) return resumedTier;
    return guestEditing ? makeGuestTier(archive) : makeDraft();
  });
  const [dirty, setDirty] = useState(Boolean(resumedTier));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(isNew);
  const [selectedId, setSelectedId] = useState<string>();
  const sheet = useRef<ComponentRef<typeof View>>(null);
  const canWrite = Boolean(token && (isNew || session?.user.id === board?.ownerId));
  const editable = editing && (canWrite || guestEditing) && !saving;

  usePreventRemove(dirty || saving, ({ data }) => {
    if (saving) return;
    Alert.alert("수정 내용을 버릴까요?", "아직 서버에 저장하지 않았어요.", [
      { text: "계속 편집", style: "cancel" },
      { text: "나가기", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  useEffect(() => {
    // 토큰 갱신으로 편집 중인 초안을 덮어쓰지 않는다.
    if (isNew || board) return;
    const controller = new AbortController();
    requestJson<SavedBoard>(origin, endpoint, token, { signal: controller.signal })
      .then(response => {
        if (controller.signal.aborted) return;
        setLoaded({ board: response, socialRevision });
        setDraft(makeDraft(response));
      })
      .catch(reason => {
        if (!controller.signal.aborted) setError(failureMessage(reason));
      });
    return () => controller.abort();
  }, [isNew, board, origin, endpoint, token, attempt, socialRevision]);

  function update(changes: Partial<BoardDraft>) {
    if (saving) return;
    setDirty(true);
    setDraft(previous => ({ ...previous, ...changes }));
  }

  async function save() {
    if (!editable || !draft.title.trim() || (tiers && draft.ranks.some(rank => !rank.name.trim()))) {
      Alert.alert("제목과 등급 이름을 확인해 주세요.");
      return;
    }
    Keyboard.dismiss();
    if (!token) {
      if (guestEditing) onConnectForTier(draft);
      return;
    }
    setSaving(true);
    try {
      const content = listContent(kind, draft);
      const saved = await requestJson<SavedBoard>(origin, endpoint, token, {
        method: isNew ? "POST" : "PUT", body: isNew ? content : { content, revision: board?.revision },
      });
      setDirty(false);
      setEditing(false);
      setPicking(false);
      setLoaded({ board: saved, socialRevision });
      setDraft(makeDraft(saved));
      if (isNew) navigation.setParams({ id: saved.id, guestTier: undefined });
    } catch (reason) {
      Alert.alert("저장하지 못했어요", failureMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!board || !canWrite || saving) return;
    setSaving(true);
    try {
      await requestJson(origin, endpoint, token, { method: "DELETE", body: { revision: board.revision } });
      setSaving(false);
      requestAnimationFrame(() => navigation.goBack());
    } catch (reason) {
      setSaving(false);
      Alert.alert("삭제하지 못했어요", failureMessage(reason));
    }
  }

  function add(movie: Movie) {
    if (draft.items.some(entry => entry.movie.id === movie.id)) return;
    const entry = { movie: toArchiveMovie(movie, archive.catalog), rankId: null, note: "" };
    update({ items: [...draft.items, entry] });
    setSelectedId(movie.id);
  }

  const selected = draft.items.find(entry => entry.movie.id === selectedId);
  const selectedIndex = draft.items.findIndex(entry => entry === selected);
  const isDefault = board && "isDefault" in board && board.isDefault;
  if (!board && !isNew) return (
    <View style={styles.content}>
      {error ? <>
        <Text style={styles.muted}>{error}</Text>
        <Action label="다시 시도" onPress={() => { setError(""); setAttempt(count => count + 1); }} />
      </> : <ActivityIndicator color="#ff4b21" />}
    </View>
  );
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content}>
      {editing ? <>
        <TextInput style={styles.input} placeholder="제목" accessibilityLabel="제목" maxLength={60}
          value={draft.title} editable={editable} onChangeText={title => update({ title })} />
        {!tiers && <TextInput style={styles.input} placeholder="리스트 설명" accessibilityLabel="리스트 설명" multiline
          value={draft.description} maxLength={500} editable={editable} onChangeText={description => update({ description })} />}
        <View style={styles.row}>
          {(Object.keys(listVisibilityLabels) as ListVisibility[]).map(value => (
            <Chip key={value} label={listVisibilityLabels[value]} selected={draft.visibility === value}
              onPress={() => update({ visibility: value })} />
          ))}
        </View>
        {guestEditing && <Text style={styles.muted}>아직 저장되지 않은 초안이에요. 계정을 연결하고 저장하기를 눌러 주세요.</Text>}
        <Action disabled={saving} label={guestEditing ? "계정 연결하고 계속 편집" : saving ? "저장 중" : "저장하기"} onPress={save} />
        <Action secondary disabled={saving} label={picking ? "영화 선택 마치기" : "＋ 영화 추가"} onPress={() => setPicking(!picking)} />
        {picking && editable && <MoviePicker onAdd={add} exclude={new Set(draft.items.map(entry => entry.movie.id))} />}
      </> : (
        <View style={styles.row}>
          {canWrite && !saving && <Chip label="편집" onPress={() => setEditing(true)} />}
          {board && board.visibility !== "private" && (
            <Chip label="링크 공유" onPress={() => {
              void Share.share({ message: origin + "/" + kind + "/" + board.id }).catch(() => Alert.alert("링크를 공유하지 못했어요."));
            }} />
          )}
          <Chip label="이미지 공유" onPress={() => {
            void shareImage(sheet).catch(() => Alert.alert("이미지를 공유하지 못했어요."));
          }} />
        </View>
      )}
      {!editing && token && board && canManageExposure(board, session?.user.id) && (
        <ListExposure
          key={board.id + ":" + board.revision}
          list={board}
          token={token}
          saving={saving}
          onSavingChange={setSaving}
        />
      )}
      {editable && tiers && (
        <View style={styles.card}>
          <Text style={styles.heading}>등급 설정</Text>
          {draft.ranks.map((rank, index) => (
            <View key={rank.id} style={styles.row}>
              <TextInput style={[styles.input, styles.flex]} maxLength={30} accessibilityLabel={(index + 1) + "번 등급 이름"}
                value={rank.name} onChangeText={name => update({ ranks: draft.ranks.map(item => item.id === rank.id ? { ...item, name } : item) })} />
              {index > 0 && <Chip label="위로" onPress={() => update({ ranks: reorder(draft.ranks, index, -1) })} />}
              {draft.ranks.length > 1 && <Chip label="삭제" onPress={() => update(removeRank(draft, rank.id))} />}
            </View>
          ))}
          {draft.ranks.length < 20 && <Chip label="등급 추가" onPress={() => update({ ranks: [...draft.ranks, { id: randomUUID(), name: "새 등급" }] })} />}
        </View>
      )}
      {editable && selected && (
        <View style={styles.card}>
          <Text style={styles.heading}>{selected.movie.title}</Text>
          {tiers ? <View style={styles.row}>
            {[...draft.ranks, { id: null, name: "미분류" }].map(rank => (
              <Chip key={rank.id ?? "unranked"} label={rank.name} selected={selected.rankId === rank.id}
                onPress={() => update({ items: draft.items.map(item => item === selected ? { ...item, rankId: rank.id } : item) })} />
            ))}
          </View> : <TextInput style={styles.input} placeholder="영화 메모" accessibilityLabel="영화 메모" maxLength={200}
            value={selected.note} onChangeText={note => update({ items: draft.items.map(item => item === selected ? { ...item, note } : item) })} />}
          <View style={styles.row}>
            {selectedIndex > 0 && <Chip label="앞으로" onPress={() => update({ items: reorder(draft.items, selectedIndex, -1) })} />}
            {selectedIndex < draft.items.length - 1 && <Chip label="뒤로" onPress={() => update({ items: reorder(draft.items, selectedIndex, 1) })} />}
            <Chip label="목록에서 빼기" onPress={() => update({ items: draft.items.filter(item => item !== selected) })} />
          </View>
        </View>
      )}
      {editing && <Text style={styles.muted}>영화를 누르면 {tiers ? "등급과 순서를" : "메모와 순서를"} 바꿀 수 있어요.</Text>}
      <View ref={sheet} collapsable={false} style={styles.card}>
        <Text style={styles.label}>MOVIEMO　/　{draft.items.length} FILMS</Text>
        <Text style={styles.heading}>{draft.title || (tiers ? "새 티어표" : "새 리스트")}</Text>
        {board && <Text style={styles.muted}>{board.ownerName} · {listVisibilityLabels[draft.visibility]}</Text>}
        {Boolean(draft.description) && <Text style={styles.muted}>{draft.description}</Text>}
        {(tiers ? [...draft.ranks, { id: null, name: "미분류" }] : [{ id: null, name: "" }]).map(rank => (
          <View key={rank.id ?? "unranked"} style={styles.line}>
            {tiers && <Text style={styles.rank}>{rank.name}</Text>}
            <View style={styles.row}>
              {draft.items.filter(item => item.rankId === rank.id).map(item => (
                <Pressable key={item.movie.id} style={tiers ? styles.tile : styles.film}
                  onPress={() => editing ? setSelectedId(item.movie.id) : navigation.push("Movie", { id: item.movie.id })}>
                  <Poster movie={item.movie} origin={origin} style={styles.poster} />
                  <View style={tiers ? undefined : styles.flex}>
                    <Text style={styles.name} numberOfLines={tiers ? 2 : 4}>{item.movie.title}</Text>
                    {!!item.note && <Text style={styles.muted}>{item.note}</Text>}
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </View>
      {canWrite && !editing && !isDefault &&
        <Action secondary disabled={saving} label={tiers ? "티어표 삭제" : "리스트 삭제"}
          onPress={() => Alert.alert("정말 삭제할까요?", draft.title, [
            { text: "취소", style: "cancel" }, { text: "삭제", style: "destructive", onPress: remove },
          ])} />}
    </ScrollView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: 18, gap: 14, paddingBottom: 44 },
  heading: { fontSize: 21, fontWeight: "800", color: colors.text, lineHeight: 27 },
  label: { fontSize: 12, fontWeight: "800", color: colors.accent, letterSpacing: 1.2 },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  card: { borderRadius: 18, backgroundColor: colors.card, padding: 16, gap: 12 },
  input: { minHeight: 48, fontSize: 16, padding: 12, borderRadius: 12, borderColor: colors.border, borderWidth: 1, color: colors.text, backgroundColor: colors.card },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  line: { gap: 8, borderTopWidth: 1, paddingTop: 12, borderColor: colors.border },
  rank: { fontSize: 18, fontWeight: "800", color: colors.accent },
  tile: { width: 68, gap: 5 },
  film: { width: "100%", flexDirection: "row", alignItems: "center", gap: 12 },
  poster: { width: 66, borderRadius: 8 },
  name: { fontSize: 14, color: colors.text, fontWeight: "700" },
}));
