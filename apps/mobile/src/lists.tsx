import { createThemedStyles } from "./appearance";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator, Alert, AppState, Keyboard, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useIsFocused, usePreventRemove } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { randomUUID } from "expo-crypto";
import { listVisibilityLabels, type FilmListSummary, type ListVisibility, type Movie, type TierListSummary } from "@moviemo/types";
import { useSocialRefresh } from "./social/requests";
import { getMemberToken, socialViewer } from "./social/model";
import { useAuth } from "./auth";
import { useArchive } from "./archive";
import { Action, Chip, Poster } from "./archive/components";
import { toArchiveMovie } from "./archive/model";
import { GuestDraftDirectory, useGuestDraft } from "./list-guest-draft";
import { useMemberDrafts } from "./member-draft-provider";
import { resumeDraft } from "./member-drafts";
import { guestDraftScope } from "./list-guest-store";
import { ListImagePreview } from "./list-image-preview";
import { ListPicker } from "./list-picker";
import { TierBoard, useTierDrag } from "./tier-drag";
import { moveTierEntry } from "./tier-drag-model";
import { AccountBoundary } from "./social";
import { SafetyActions } from "./social/safety";
import { ApiError, requestJson } from "./native-api";
import { ListDiscovery, ListExposure } from "./list-discovery";
import { canManageExposure } from "./list-discovery-model";
import {
  appendBoardMovies, defaultBoard, getRankPosition, listContent, makeDraft, makeGuestTier,
  moveWithinRank, removeRank, reorder, type BoardDraft, type SavedBoard,
} from "./list-model";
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
  const { session, openLogin, loading, project } = useAuth();
  const { saving, ready, origin } = useArchive();
  const focused = useIsFocused();
  const guestScope = guestDraftScope(origin, project, session?.user.is_anonymous ? session.user.id : undefined);
  const { kind, id, discoveryId } = props.route.params;
  const token = getMemberToken(socialViewer(session));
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
          {kind === "tier-lists" && !loading && focused && (
            <GuestDraftDirectory key={guestScope} scope={guestScope} disabled={!ready || saving}
              onOpen={guestTier => props.navigation.push("Lists", { kind, id: "new", guestTier })} />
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
  const { drafts, discard } = useMemberDrafts();
  const pending = token ? drafts.filter(item => item.kind === kind) : [];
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
      {pending.map(item => (
        <View key={item.key} style={styles.card}>
          <Text style={styles.heading}>{item.draft.title.trim() || "제목 없는 초안"}</Text>
          <Text style={styles.muted}>임시 보관 · {item.draft.items.length}편 · 앱 종료 또는 로그아웃 시 삭제</Text>
          <View style={styles.row}>
            <Chip label="이어서 편집" onPress={() =>
              navigation.push("Lists", { kind, id: item.boardId, draftKey: item.key })} />
            <Chip label="초안 버리기" onPress={() => Alert.alert("보관한 초안을 버릴까요?", "버린 초안은 복구할 수 없어요.", [
              { text: "취소", style: "cancel" },
              { text: "버리기", style: "destructive", onPress: () => discard(item.key) },
            ])} />
          </View>
        </View>
      ))}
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
  const { session, project } = useAuth();
  const { kind, id } = route.params;
  const isNew = id === "new";
  const tiers = kind === "tier-lists";
  const root = "/api/" + kind;
  const endpoint = isNew ? root : root + "/" + encodeURIComponent(id ?? "");
  const { revision: socialRevision } = useSocialRefresh();
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const canReadShared = focused && foreground;
  // 공유 링크는 게스트의 차단 관계도 확인한다. 편집과 저장에는 회원 토큰만 사용한다.
  const viewerToken = session?.access_token;
  const [loaded, setLoaded] = useState<{ board: SavedBoard; socialRevision: number }>();
  // 회원 차단 뒤 타인의 공유 내용은 재확인한다. 내가 편집 중인 초안은 유지한다.
  const ownBoard = session && session.user.id === loaded?.board.ownerId;
  const board = ownBoard || (canReadShared && loaded?.socialRevision === socialRevision) ? loaded?.board : undefined;
  const guestEditing = !token && tiers && isNew;
  const resumedTier = isNew && tiers ? route.params.guestTier : undefined;
  const memberDrafts = useMemberDrafts();
  const [draftKey] = useState(() => isNew ? route.params.draftKey ?? randomUUID() : kind + "/" + id);
  const [pending] = useState(() => token && !resumedTier
    ? memberDrafts.drafts.find(item => item.key === draftKey && item.kind === kind && item.boardId === id)
    : undefined);
  const [draft, setDraft] = useState<BoardDraft>(() => {
    if (pending && isNew) return pending.draft;
    if (resumedTier) return resumedTier;
    return guestEditing ? makeGuestTier(archive) : makeDraft();
  });
  const [dirty, setDirty] = useState(Boolean(resumedTier || (isNew && pending)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(isNew);
  const [conflicted, setConflicted] = useState(Boolean(isNew && pending?.conflicted));
  const [preview, setPreview] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const sheet = useRef<ComponentRef<typeof View>>(null);
  const canWrite = Boolean(token && (isNew || ownBoard));
  const editable = editing && (canWrite || guestEditing) && !saving;

  const guestStorage = useGuestDraft(
    guestEditing ? guestDraftScope(origin, project, session?.user.id) : undefined,
    draft,
    token ? resumedTier : undefined,
  );

  usePreventRemove(dirty || saving || guestEditing, ({ data }) => {
    if (saving) return;
    if (guestEditing) {
      guestStorage.confirmExit(() => navigation.dispatch(data.action));
      return;
    }
    Alert.alert("잠시 보관할까요?", "이 앱을 종료하거나 로그아웃하기 전까지 목록에서 이어서 편집할 수 있어요.", [
      { text: "계속 편집", style: "cancel" },
      { text: "초안 버리기", style: "destructive", onPress: () => {
        memberDrafts.discard(draftKey);
        navigation.dispatch(data.action);
      } },
      { text: "초안 보관", onPress: () => {
        if (!canWrite || !id) return;
        memberDrafts.retain({ key: draftKey, kind, boardId: id, revision: board?.revision, conflicted, draft });
        navigation.dispatch(data.action);
      } },
    ]);
  });

  useEffect(() => {
    if (isNew || ownBoard) return;
    // 다른 앱과 화면을 다녀온 사이 공유가 취소되면 재확인 전까지 영화 메모도 가린다.
    function hideSharedBoard() {
      setLoaded(undefined);
      setPreview(false);
      setError("");
    }
    const unsubscribe = navigation.addListener("blur", hideSharedBoard);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background") {
        hideSharedBoard();
        setForeground(false);
      }
      if (state === "active") setForeground(true);
    });
    return () => {
      unsubscribe();
      subscription.remove();
    };
  }, [navigation, ownBoard, isNew]);

  useEffect(() => {
    // 토큰 갱신으로 편집 중인 초안을 덮어쓰지 않는다.
    if (isNew || ownBoard || !canReadShared) return;
    const controller = new AbortController();
    requestJson<SavedBoard>(origin, endpoint, viewerToken, { signal: controller.signal })
      .then(response => {
        if (controller.signal.aborted) return;
        setLoaded({ board: response, socialRevision });
        const restored = pending && resumeDraft(pending, response, session?.user.id);
        setDraft(restored?.draft ?? makeDraft(response));
        if (restored) {
          setDirty(true);
          setEditing(true);
          setConflicted(restored.conflicted);
        }
      })
      .catch(reason => {
        if (!controller.signal.aborted) setError(failureMessage(reason));
      });
    return () => controller.abort();
  }, [isNew, ownBoard, canReadShared, origin, endpoint, viewerToken, attempt, socialRevision, pending, session?.user.id]);

  function update(changes: Partial<BoardDraft>) {
    if (saving) return;
    setDirty(true);
    setDraft(previous => ({ ...previous, ...changes }));
  }

  const cancelsGroupSharing = !tiers && !!board && board.visibility !== "private" && draft.visibility === "private";

  function confirmSave() {
    if (cancelsGroupSharing && !conflicted) {
      Alert.alert("나만 보기로 저장할까요?", "모든 그룹에서 공유가 취소돼요. 다시 공개해도 그룹에는 직접 올려야 해요.", [
        { text: "취소", style: "cancel" },
        { text: "나만 보기로 저장", onPress: () => void save() },
      ]);
      return;
    }
    void save();
  }

  async function save() {
    if (!editable || !draft.title.trim() || (tiers && draft.ranks.some(rank => !rank.name.trim()))) {
      Alert.alert("제목과 등급 이름을 확인해 주세요.");
      return;
    }
    Keyboard.dismiss();
    if (!token) {
      if (guestEditing) guestStorage.connect(onConnectForTier);
      return;
    }
    setSaving(true);
    try {
      const content = listContent(kind, conflicted ? { ...draft, visibility: "private" } : draft);
      const creating = isNew || conflicted;
      const saved = await requestJson<SavedBoard>(origin, creating ? root : endpoint, token, {
        method: creating ? "POST" : "PUT", body: creating ? content : { content, revision: board?.revision },
      });
      setDirty(false);
      memberDrafts.discard(draftKey);
      setConflicted(false);
      setEditing(false);
      setPicking(false);
      setLoaded({ board: saved, socialRevision });
      setDraft(makeDraft(saved));
      if (creating) navigation.setParams({ id: saved.id, guestTier: undefined, draftKey: undefined });
    } catch (reason) {
      if (!isNew && !conflicted && reason instanceof ApiError && (reason.status === 409 || reason.status === 404)) {
        setConflicted(true);
      } else {
        Alert.alert("저장하지 못했어요", failureMessage(reason));
      }
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!board || !canWrite || saving) return;
    setSaving(true);
    try {
      await requestJson(origin, endpoint, token, { method: "DELETE", body: { revision: board.revision } });
      memberDrafts.discard(draftKey);
      setSaving(false);
      requestAnimationFrame(() => navigation.goBack());
    } catch (reason) {
      setSaving(false);
      Alert.alert("삭제하지 못했어요", failureMessage(reason));
    }
  }

  function addMovies(movies: Movie[], rankId: string | null) {
    if (!editable) return;
    const catalog = new Map(archive.catalog.map(movie => [movie.id, movie]));
    const normalized = movies.map(movie => {
      const known = catalog.get(movie.id);
      return toArchiveMovie(movie, known ? [known] : []);
    });
    const items = appendBoardMovies(draft.items, normalized, rankId);
    if (items !== draft.items) update({ items });
  }

  function removeMovie(movieId: string) {
    update({ items: draft.items.filter(entry => entry.movie.id !== movieId) });
    setSelectedId(undefined);
  }

  const [rankEditorOpen, setRankEditorOpen] = useState(false);
  const tierDrag = useTierDrag({
    enabled: tiers && editable && focused && foreground,
    items: draft.items, ranks: draft.ranks, onSelect: setSelectedId,
    onChange: items => update({ items }),
  });
  const selected = draft.items.find(entry => entry.movie.id === selectedId);
  const position = selected && getRankPosition(draft.items, selected);
  const isDefault = board && "isDefault" in board && board.isDefault;
  if (!board && !isNew) return (
    <View style={styles.content}>
      {error ? <>
        <Text style={styles.muted}>{error}</Text>
        <Action label="다시 시도" onPress={() => { setError(""); setAttempt(count => count + 1); }} />
        {pending && <Action secondary label="초안을 비공개 사본으로 열기" onPress={() => {
          const copyKey = randomUUID();
          memberDrafts.retain({ ...pending, key: copyKey, boardId: "new", conflicted: true });
          memberDrafts.discard(draftKey);
          navigation.setParams({ id: "new", draftKey: copyKey });
        }} />}
      </> : <ActivityIndicator color="#ff4b21" />}
    </View>
  );
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content}
      {...(tiers ? tierDrag.scrollProps : {})}>
      {editing ? <>
        <TextInput style={styles.input} placeholder="제목" accessibilityLabel="제목" maxLength={60}
          value={draft.title} editable={editable} onChangeText={title => update({ title })} />
        {!tiers && <TextInput style={styles.input} placeholder="리스트 설명" accessibilityLabel="리스트 설명" multiline
          value={draft.description} maxLength={500} editable={editable} onChangeText={description => update({ description })} />}
        <Text style={styles.label}>공개 범위</Text>
        {!conflicted && <View style={styles.row}>
          {(Object.keys(listVisibilityLabels) as ListVisibility[]).map(value => (
            <Chip key={value} label={listVisibilityLabels[value]} selected={draft.visibility === value}
              onPress={() => update({ visibility: value })} />
          ))}
        </View>}
        {conflicted ? (
          <Text accessibilityRole="alert" style={styles.muted}>
            원본이 변경되거나 삭제됐어요. 편집한 내용은 나만 볼 수 있는 새 사본으로 저장할 수 있어요.
          </Text>
        ) : (
          <>
            {cancelsGroupSharing && <Text style={styles.muted}>저장하면 모든 그룹에서 공유가 취소돼요.</Text>}
            {!tiers && draft.visibility !== "private" && (
              <Text style={styles.muted}>리스트를 공유한 그룹에서는 친구가 아닌 멤버도 영화별 메모를 볼 수 있어요.</Text>
            )}
            {!tiers && board?.visibility === "public" && (draft.visibility !== "public" || !draft.items.length) && (
              <Text style={styles.muted}>발견에 소개 중이라면 다른 회원의 저장 목록에서도 사라져요.</Text>
            )}
            {isDefault && <Text style={styles.muted}>새로 별점을 남긴 영화도 자동으로 추가되어 선택한 공개 범위에 따라 보여요.</Text>}
          </>
        )}
        {guestEditing && (
          <Text style={styles.muted}>
            {guestStorage.failed
              ? "기기에 임시 저장하지 못했어요. 편집을 마치기 전에 초안을 다시 보관해 주세요."
              : "이 기기에만 임시 저장해요. 계정을 연결하면 이어서 편집하고 저장할 수 있어요."}
          </Text>
        )}
        {token && resumedTier && <Text style={styles.muted}>로그인 전에 작성한 초안이에요. 공개 범위를 확인한 후 저장해 주세요.</Text>}
        <Action disabled={saving} onPress={confirmSave}
          label={saving ? "저장 중" : conflicted ? "비공개 사본 저장" : guestEditing ? "계정 연결하고 계속 편집" : "저장하기"} />
        <Action secondary disabled={saving} label={picking ? "영화 선택 마치기" : "＋ 영화 추가"} onPress={() => setPicking(!picking)} />
        {picking && editable && (
          <ListPicker ranks={tiers ? draft.ranks : undefined} items={draft.items} onAdd={addMovies} onRemove={removeMovie} />
        )}
      </> : (
        <View style={styles.row}>
          {canWrite && !saving && <Chip label="편집" onPress={() => setEditing(true)} />}
          {board && board.visibility !== "private" && (
            <Chip label="링크 공유" onPress={() => {
              void Share.share({ message: origin + "/" + kind + "/" + board.id }).catch(() => Alert.alert("링크를 공유하지 못했어요."));
            }} />
          )}
          {tiers ? (
            draft.items.some(item => item.rankId !== null) && <Chip label="이미지 저장" onPress={() => setPreview(true)} />
          ) : (
            <Chip label="이미지 공유" onPress={() => {
              void shareImage(sheet).catch(() => Alert.alert("이미지를 공유하지 못했어요."));
            }} />
          )}
          {preview && tiers && <ListImagePreview tier={draft} origin={origin} owner={board?.ownerName} onClose={() => setPreview(false)} />}
        </View>
      )}
      {!editing && board && !ownBoard && (
        <AccountBoundary origin={origin} onMovie={movieId => navigation.push("Movie", { id: movieId })}
          onOpenList={listId => navigation.push("Lists", { kind: "lists", id: listId })}
          onOpenTier={tierId => navigation.push("Lists", { kind: "tier-lists", id: tierId })}>
          <SafetyActions name={board.ownerName} target={{ targetType: "profile", targetUserId: board.ownerId }} />
          {"listed" in board && board.listed === true && (
            <Action secondary label="리스트 저장 및 관람률 보기"
              onPress={() => navigation.push("Lists", { kind: "lists", discoveryId: board.id })} />
          )}
        </AccountBoundary>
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
        <View style={styles.row}>
          <Text style={[styles.heading, styles.flex]}>티어</Text>
          <Chip label={rankEditorOpen ? "수정 완료" : "티어 수정"} onPress={() => setRankEditorOpen(open => !open)} />
          {draft.ranks.length < 20 && <Chip label="＋ 티어 추가" onPress={() => {
            setRankEditorOpen(true);
            update({ ranks: [...draft.ranks, { id: randomUUID(), name: "새 등급" }] });
          }} />}
        </View>
      )}
      {editable && tiers && rankEditorOpen && (
        <View style={styles.card}>
          {draft.ranks.map((rank, index) => (
            <View key={rank.id} style={styles.row}>
              <TextInput style={[styles.input, styles.rankInput]} maxLength={30} accessibilityLabel={(index + 1) + "번 등급 이름"}
                value={rank.name} onChangeText={name => update({ ranks: draft.ranks.map(item => item.id === rank.id ? { ...item, name } : item) })} />
              {index > 0 && <Chip label="위로" onPress={() => update({ ranks: reorder(draft.ranks, index, -1) })} />}
              {index < draft.ranks.length - 1 && <Chip label="아래로" onPress={() => update({ ranks: reorder(draft.ranks, index, 1) })} />}
              {draft.ranks.length > 1 && <Chip label="삭제" onPress={() => update(removeRank(draft, rank.id))} />}
            </View>
          ))}
        </View>
      )}
      {editable && selected && position && (
        <Modal transparent animationType="fade" onRequestClose={() => setSelectedId(undefined)}>
          <View style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="닫기" accessibilityRole="button"
              onPress={() => setSelectedId(undefined)} />
            <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
              style={styles.panel} contentContainerStyle={styles.card}>
              <Text style={styles.heading}>{selected.movie.title}</Text>
              {tiers ? <View style={styles.row}>
                {[...draft.ranks, { id: null, name: "미분류" }].map(rank => (
                  <Chip key={rank.id ?? "unranked"} label={rank.name} selected={selected.rankId === rank.id}
                    onPress={() => {
                      if (selected.rankId === rank.id) return;
                      update({ items: moveTierEntry(draft.items, selected, { rankId: rank.id, slot: draft.items.length }) });
                    }} />
                ))}
              </View> : <TextInput style={styles.input} placeholder="영화 메모" accessibilityLabel="영화 메모" maxLength={200}
                value={selected.note} onChangeText={note => update({ items: draft.items.map(item => item === selected ? { ...item, note } : item) })} />}
              <View style={styles.row}>
                {position.index > 0 && <Chip label="앞으로" onPress={() => update({ items: moveWithinRank(draft.items, selected, -1) })} />}
                {position.index < position.count - 1 && <Chip label="뒤로" onPress={() => update({ items: moveWithinRank(draft.items, selected, 1) })} />}
                <Chip label="목록에서 빼기" onPress={() => removeMovie(selected.movie.id)} />
              </View>
              <Text style={styles.muted}>{position.count}편 중 {position.index + 1}번째</Text>
              <Action label="완료" onPress={() => setSelectedId(undefined)} />
            </ScrollView>
          </View>
        </Modal>
      )}
      {editing && <Text style={styles.muted}>{tiers
        ? "포스터를 길게 눌러 옮기세요. 한 번 누르면 등급과 순서를 바꿀 수 있어요."
        : "영화를 누르면 메모와 순서를 바꿀 수 있어요."}</Text>}
      {(!tiers || !editing) && <View ref={sheet} collapsable={false} style={styles.card}>
        <Text style={styles.label}>MOVIEMO　/　{draft.items.length} FILMS</Text>
        <Text style={styles.heading}>{draft.title || (tiers ? "새 티어표" : "새 리스트")}</Text>
        {board && <Text style={styles.muted}>{board.ownerName} · {listVisibilityLabels[draft.visibility]}</Text>}
        {Boolean(draft.description) && <Text style={styles.muted}>{draft.description}</Text>}
        {!tiers && <View style={styles.line}>
          {draft.items.map(item => (
            <Pressable key={item.movie.id} style={styles.film}
              onPress={() => editing ? setSelectedId(item.movie.id) : navigation.push("Movie", { id: item.movie.id })}>
              <Poster movie={item.movie} origin={origin} style={styles.poster} />
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={4}>{item.movie.title}</Text>
                {!!item.note && <Text style={styles.muted}>{item.note}</Text>}
              </View>
            </Pressable>
          ))}
        </View>}
      </View>}
      {tiers && <TierBoard drag={tierDrag} origin={origin} disabled={saving}
        onDetails={id => navigation.push("Movie", { id })} />}
      {canWrite && !editing && !isDefault &&
        <Action secondary disabled={saving} label={tiers ? "티어표 삭제" : "리스트 삭제"}
          onPress={() => Alert.alert("정말 삭제할까요?", draft.title, [
            { text: "취소", style: "cancel" }, { text: "삭제", style: "destructive", onPress: remove },
          ])} />}
    </ScrollView>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  backdrop: { flex: 1, justifyContent: "center", backgroundColor: "#0007", padding: 18 },
  panel: { maxHeight: "82%", flexGrow: 0, borderRadius: 18 },
  flex: { flex: 1 },
  content: { padding: 18, gap: 14, paddingBottom: 44 },
  heading: { fontSize: 21, fontWeight: "800", color: colors.text, lineHeight: 27 },
  label: { fontSize: 12, fontWeight: "800", color: colors.accentText, letterSpacing: 1.2 },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  card: { borderRadius: 18, backgroundColor: colors.card, padding: 16, gap: 12 },
  input: { minHeight: 48, fontSize: 16, padding: 12, borderRadius: 12, borderColor: colors.border, borderWidth: 1, color: colors.text, backgroundColor: colors.card },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  line: { gap: 8, borderTopWidth: 1, paddingTop: 12, borderColor: colors.border },
  rankInput: { minWidth: 100, flexGrow: 1 },
  film: { width: "100%", flexDirection: "row", alignItems: "center", gap: 12 },
  poster: { width: 66, borderRadius: 8 },
  name: { fontSize: 14, color: colors.text, fontWeight: "700" },
}));
