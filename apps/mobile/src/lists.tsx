import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, useI18n } from "@moviemo/i18n/client";
import { createThemedStyles } from "./appearance";
import { useEffect, useState } from "react";
import {
  ActivityIndicator, AppState, Keyboard, Modal, Pressable, ScrollView, Share, StyleSheet, View,
} from "react-native";
import { Text, TextInput } from "./typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { useIsFocused, usePreventRemove } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { randomUUID } from "expo-crypto";
import { listVisibilityLabels, type FilmListSummary, type ListVisibility, type Movie, type TierListSummary } from "@moviemo/types";
import { useSocialRefresh } from "./social/requests";
import { createVisibleRequest } from "./social/visible-request";
import { useAuth } from "./auth";
import { useArchive } from "./archive";
import { Action, Chip } from "./archive/components";
import { toArchiveMovie } from "./archive/model";
import { finishTransfer, GuestDraftDirectory, GuestRecovery, useGuestDraft, useGuestTransfer } from "./list-guest-draft";
import { useMemberDrafts, usePendingBoard } from "./member-draft-provider";
import { resumeDraft } from "./member-drafts";
import { guestDraftScope, guestTransferKey, memberTransferScope } from "./list-guest-store";
import { ListImagePreview } from "./list-image-preview";
import { FilmListGallery, FilmListSharePreview } from "./list-gallery";
import { ListPicker } from "./list-picker";
import { createTransferredTier, defaultTierPath, tierSummariesPath } from "./list-tier-transfer";
import { TierBoard, useTierDrag } from "./tier-drag";
import { moveTierEntry, rankColors } from "./tier-drag-model";
import { AccountBoundary } from "./social";
import { SafetyActions } from "./social/safety";
import { ApiError, requestJson } from "./native-api";
import { ListDiscovery, ListExposure } from "./list-discovery";
import { ListPosters } from "./list-browser";
import { canManageExposure } from "./list-discovery-model";
import {
  appendBoardMovies, defaultBoard, getRankPosition, listContent, makeDraft, makeGuestTier,
  moveWithinRank, removeRank, reorder, type BoardDraft, type SavedBoard,
} from "./list-model";
import type { AppRoutes } from "./navigation";
import { AlertHost, showAlert } from "./app-alert";

type Props = NativeStackScreenProps<AppRoutes, "Lists"> & {
  onConnectForTier: (draft: BoardDraft) => void;
};
type Summary = FilmListSummary | TierListSummary;
const noTierItems: BoardDraft["items"] = [];

function failureMessage(error: unknown) {
  const t = getTranslator(getClientLocale());
  return error instanceof ApiError ? error.message : t("네트워크 연결을 확인하고 다시 시도해 주세요.");
}

export function ListsScreen(props: Props) {
  const { t } = useI18n();
  const styles = useStyles();
  const { session, openLogin, loading, project } = useAuth();
  const { saving, ready, origin } = useArchive("full");
  const focused = useIsFocused();
  const guestScope = guestDraftScope(origin, project, session?.user.is_anonymous ? session.user.id : undefined);
  const { kind, id, discoveryId, browseLists } = props.route.params;
  const token = session?.access_token;
  if (kind === "lists" && !id) {
    return (
      <SafeAreaView edges={["bottom", "left", "right"]} style={styles.page}>
        <ListDiscovery navigation={props.navigation} discoveryId={discoveryId} browseLists={browseLists}>
          <Directory {...props} token={token} />
        </ListDiscovery>
      </SafeAreaView>
    );
  }
  const requiresSession = !id || (id === "new" && kind === "lists");
  if (!token && requiresSession) {
    return (
      <SafeAreaView edges={["bottom", "left", "right"]} style={styles.page}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>{kind === "lists" ? t("나만의 리스트 만들기") : t("나만의 티어표 만들기")}</Text>
          <Text style={styles.muted}>
            {kind === "tier-lists"
              ? t("별점으로 티어표를 만들고 영화와 등급을 바꿔 보세요. 저장하고 공유할 때 계정을 연결해요.")
              : t("계정을 연결하면 리스트를 만들고 친구와 공유할 수 있어요. 관람 기록과 찜은 지금도 남길 수 있어요.")}
          </Text>
          {kind === "tier-lists" && !loading && focused && (
            <GuestDraftDirectory key={guestScope} scope={guestScope} disabled={!ready || saving}
              onOpen={guestTier => props.navigation.push("Lists", { kind, id: "new", guestTier })} />
          )}
          <Action secondary={kind === "tier-lists"} label={t("계정 연결하기")} disabled={loading || saving} onPress={openLogin} />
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
  const { t } = useI18n();
  const styles = useStyles();
  const { kind } = route.params;
  const { drafts, discard } = useMemberDrafts();
  const pending = token ? drafts.filter(item => item.kind === kind) : [];
  const pendingTransferKeys = pending.flatMap(item => item.guestTransfer ? [guestTransferKey(item.guestTransfer)] : []);
  const { origin, archive, ready } = useArchive();
  const { session, project } = useAuth();
  const transferScope = token && session ? memberTransferScope(origin, project, session.user.id) : undefined;
  const [boards, setBoards] = useState<Summary[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const focused = useIsFocused();
  const [creating, setCreating] = useState(false);
  const tiers = kind === "tier-lists";
  const endpoint = tiers ? tierSummariesPath : "/api/lists?view=summary";

  useEffect(() => {
    if (!focused || !token) return;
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
      const board = await requestJson<SavedBoard>(origin, defaultTierPath, token, {
        method: "POST", body: defaultBoard(archive, t),
      });
      if (navigation.isFocused()) navigation.push("Lists", { kind, id: board.id });
    } catch (reason) {
      showAlert(t("기본 티어표를 열지 못했어요"), failureMessage(reason));
    } finally {
      setCreating(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Action label={tiers ? t("새 티어표 만들기") : t("새 리스트 만들기")}
        onPress={() => navigation.push("Lists", { kind, id: "new" })} />
      {tiers && focused && transferScope && (
        <GuestRecovery key={JSON.stringify([transferScope, pendingTransferKeys])} memberScope={transferScope} pendingKeys={pendingTransferKeys}
          onOpen={guestTier => navigation.push("Lists", { kind, id: "new", guestTier })} />
      )}
      {pending.map(item => (
        <View key={item.key} style={styles.card}>
          <Text style={styles.heading}>{item.draft.title.trim() || t("제목 없는 초안")}</Text>
          <Text style={styles.muted}>
            {item.guestTransfer
              ? t("임시 보관 · {count}편 · 앱 종료 또는 로그아웃 시 로그인 전 원본만 남아요.", { count: item.draft.items.length })
              : t("임시 보관 · {count}편 · 앱 종료 또는 로그아웃 시 삭제", { count: item.draft.items.length })}
          </Text>
          <View style={styles.row}>
            <Chip label={t("이어서 편집")} onPress={() =>
              navigation.push("Lists", { kind, id: item.boardId, draftKey: item.key })} />
            <Chip label={t("초안 버리기")} onPress={() => showAlert(t("보관한 초안을 버릴까요?"), t("버린 초안은 복구할 수 없어요."), [
              { text: t("취소"), style: "cancel" },
              { text: t("버리기"), style: "destructive", onPress: async () => {
                await finishTransfer(transferScope, item.guestTransfer);
                discard(item.key);
              } },
            ])} />
          </View>
        </View>
      ))}
      {error ? <>
        <Text style={styles.muted}>{error}</Text>
        <Action secondary label={t("다시 시도")} onPress={() => setAttempt(count => count + 1)} />
      </> : !boards ? <ActivityIndicator color="#ff4b21" /> : <>
        {tiers && !boards.some(row => "isDefault" in row && row.isDefault) &&
          <Action secondary disabled={!ready || creating} label={t("내 별점으로 기본 티어표 만들기")} onPress={createDefault} />}
        {!boards.length && <Text style={styles.muted}>{tiers ? t("아직 만든 티어표가 없어요.") : t("아직 만든 리스트가 없어요.")}</Text>}
        {boards.map(board => (
          <Pressable key={board.id} accessibilityRole="button" style={styles.card}
            onPress={() => navigation.push("Lists", { kind, id: board.id })}>
            {"ranks" in board ? (
              <View style={styles.row}>
                {board.ranks.map((rank, index) => (
                  <Text key={rank.id} numberOfLines={1}
                    style={[styles.rankPreview, { backgroundColor: rankColors[index % rankColors.length] }]}>{rank.name}</Text>
                ))}
              </View>
            ) : <ListPosters posters={board.posters} />}
            <Text style={styles.heading}>{board.title}</Text>
            {"description" in board && !!board.description && <Text style={styles.muted} numberOfLines={2}>{board.description}</Text>}
            {"isDefault" in board && board.isDefault && <Text style={styles.label}>{t("기본 티어표")}</Text>}
            <Text style={styles.muted}>{t(listVisibilityLabels[board.visibility])} · {t("{count}편", { count: "movieCount" in board ? board.movieCount : board.itemCount })}</Text>
          </Pressable>
        ))}
      </>}
    </ScrollView>
  );
}

function Board({ route, navigation, token, onConnectForTier }: Props & { token?: string }) {
  const { t } = useI18n();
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
  const viewerToken = session?.access_token;
  const [loaded, setLoaded] = useState<{ board: SavedBoard; socialRevision: number }>();
  // 회원 차단 뒤 타인의 공유 내용은 재확인한다. 내가 편집 중인 초안은 유지한다.
  const ownBoard = Boolean(token && session && session.user.id === loaded?.board.ownerId);
  const sharedAccessChecked = focused && loaded?.socialRevision === socialRevision;
  const board = ownBoard || sharedAccessChecked ? loaded?.board : undefined;
  const guestEditing = !token && tiers && isNew;
  const resumedTier = isNew && tiers ? route.params.guestTier : undefined;
  const memberDrafts = useMemberDrafts();
  const [draftKey] = useState(() => isNew ? route.params.draftKey ?? randomUUID() : kind + "/" + id);
  const pending = token && !resumedTier
    ? memberDrafts.drafts.find(item => item.key === draftKey && item.kind === kind && item.boardId === id)
    : undefined;
  const [copyKey] = useState(() => pending?.copyKey ?? randomUUID());
  const [viewingLatest, setViewingLatest] = useState(false);
  const [draft, setDraft] = useState<BoardDraft>(() => {
    if (pending && isNew) return pending.draft;
    if (resumedTier) return resumedTier;
    return guestEditing ? makeGuestTier(archive, t) : makeDraft();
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
  const canWrite = Boolean(token && (isNew || ownBoard));
  const editable = editing && (canWrite || guestEditing) && !saving;
  usePendingBoard(Boolean(token) && (dirty || saving));

  const guestStorage = useGuestDraft(
    guestEditing ? guestDraftScope(origin, project, session?.user.id) : undefined,
    draft,
  );
  const transferScope = token && session ? memberTransferScope(origin, project, session.user.id) : undefined;
  const connectedTransfer = useGuestTransfer(transferScope, token ? resumedTier : undefined);
  const guestTransfer = pending?.guestTransfer ?? connectedTransfer;

  usePreventRemove(dirty || saving || guestEditing, ({ data }) => {
    if (saving) return;
    if (guestEditing) {
      guestStorage.confirmExit(() => navigation.dispatch(data.action));
      return;
    }
    showAlert(t("잠시 보관할까요?"), t("이 앱을 종료하거나 로그아웃하기 전까지 목록에서 이어서 편집할 수 있어요."), [
      { text: t("계속 편집"), style: "cancel" },
      { text: t("초안 버리기"), style: "destructive", onPress: async () => {
        await finishTransfer(transferScope, guestTransfer);
        memberDrafts.discard(draftKey);
        navigation.dispatch(data.action);
      } },
      { text: t("초안 보관"), onPress: () => {
        if (!canWrite || !id) return;
        memberDrafts.retain({ key: draftKey, copyKey, kind, boardId: id, revision: board?.revision, conflicted, draft, guestTransfer });
        navigation.dispatch(data.action);
      } },
    ]);
  });

  useEffect(() => {
    // 타인의 표만 권한을 재조회한다. 내 표를 편집할 때는 토큰이 갱신돼도 초안을 유지한다.
    if (isNew || ownBoard || !focused) return;
    const request = createVisibleRequest<SavedBoard>({
      fetchData: signal => requestJson<SavedBoard>(origin, endpoint, viewerToken, { signal }),
      describeError: reason => ({ message: failureMessage(reason), retryable: false }),
      revalidateAccess: true,
      publish(result) {
        if (result.status !== "ready") {
          setLoaded(undefined);
          setPreview(false);
          setError(result.status === "error" ? result.message : "");
          return;
        }
        const response = result.data;
        setError("");
        setLoaded({ board: response, socialRevision });
        const restored = !viewingLatest && pending ? resumeDraft(pending, response, session?.user.id) : undefined;
        setDraft(restored?.draft ?? makeDraft(response));
        if (restored) {
          setDirty(true);
          setEditing(true);
          setConflicted(restored.conflicted);
        }
      },
    });
    // 복귀 시 접근을 다시 확인할 때까지 공유 메모와 이미지 미리보기를 모두 가린다.
    const unsubscribeBlur = navigation.addListener("blur", () => request.changeVisibility(false));
    const appState = AppState.addEventListener("change", state => {
      request.changeVisibility(state === "active" && navigation.isFocused());
    });
    function refresh() {
      if (AppState.currentState === "active" && navigation.isFocused()) void request.load();
    }
    const unsubscribeFocus = navigation.addListener("focus", refresh);
    refresh();
    const timer = setInterval(refresh, 30_000);
    return () => {
      unsubscribeBlur();
      unsubscribeFocus();
      appState.remove();
      clearInterval(timer);
      request.cancel();
    };
  }, [isNew, ownBoard, focused, navigation, origin, endpoint, viewerToken, attempt, socialRevision, pending, session?.user.id, viewingLatest]);

  function openLatestAndKeepDraft() {
    if (!ownBoard || !board || !conflicted || saving) return;
    memberDrafts.retain({ key: draftKey, copyKey, kind, boardId: board.id, revision: board.revision, conflicted, draft });
    setViewingLatest(true);
    setDirty(false);
    setEditing(false);
    setPicking(false);
    setConflicted(false);
    setLoaded(undefined);
  }

  function reopenConflict() {
    if (!pending || !board) return;
    const restored = resumeDraft(pending, board, session?.user.id);
    if (!restored) return;
    setViewingLatest(false);
    setDraft(restored.draft);
    setDirty(true);
    setEditing(true);
    setConflicted(restored.conflicted);
  }

  function update(changes: Partial<BoardDraft>) {
    if (saving) return;
    setDirty(true);
    setDraft(previous => ({ ...previous, ...changes }));
  }

  const cancelsGroupSharing = !tiers && !!board && board.visibility !== "private" && draft.visibility === "private";

  function saveLabel() {
    if (saving) return t("저장 중");
    if (conflicted) return t("비공개 사본 저장");
    if (guestEditing) return t("계정 연결하고 계속 편집");
    return t("저장하기");
  }

  function confirmSave() {
    if (cancelsGroupSharing && !conflicted) {
      showAlert(t("나만 보기로 저장할까요?"), t("모든 그룹에서 공유가 취소돼요. 다시 공개해도 그룹에는 직접 올려야 해요."), [
        { text: t("취소"), style: "cancel" },
        { text: t("나만 보기로 저장"), onPress: () => void save() },
      ]);
      return;
    }
    void save();
  }

  async function save() {
    if (!editable || !draft.title.trim() || (tiers && draft.ranks.some(rank => !rank.name.trim()))) {
      showAlert(t("제목과 등급 이름을 확인해 주세요."));
      return;
    }
    Keyboard.dismiss();
    if (!token) {
      if (guestEditing) {
        setSaving(true);
        try {
          await guestStorage.connect(onConnectForTier);
        } finally {
          setSaving(false);
        }
      }
      return;
    }
    setSaving(true);
    try {
      const content = listContent(kind, conflicted ? { ...draft, visibility: "private" } : draft);
      const creating = isNew || conflicted;
      const saved = isNew && guestTransfer && !conflicted && "ranks" in content
        ? await createTransferredTier(origin, token, content, guestTransfer.transferId)
        : await requestJson<SavedBoard>(origin, creating ? root : endpoint, token, {
          method: creating ? "POST" : "PUT",
          creationKey: creating ? (conflicted ? copyKey : draftKey) : undefined,
          body: creating ? content : { content, revision: board?.revision },
        });
      if (!saved) {
        showAlert(t("다른 기기에서 기본 티어표를 만들었어요."), t("초안은 그대로 보관했어요. 다시 저장하면 별도의 티어표로 만들어요."));
        return;
      }
      await finishTransfer(transferScope, guestTransfer);
      setDirty(false);
      memberDrafts.discard(draftKey);
      setConflicted(false);
      setEditing(false);
      setPicking(false);
      setLoaded({ board: saved, socialRevision });
      setDraft(makeDraft(saved));
      if (creating) navigation.setParams({ id: saved.id, guestTier: undefined, draftKey: undefined });
    } catch (reason) {
      const savedEarlier = reason instanceof ApiError && reason.code === "CREATION_CHANGED";
      const staleBoard = !isNew && reason instanceof ApiError && (reason.status === 409 || reason.status === 404);
      if (!conflicted && (savedEarlier || staleBoard)) {
        setConflicted(true);
      } else {
        showAlert(t("저장하지 못했어요"), failureMessage(reason));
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
      showAlert(t("삭제하지 못했어요"), failureMessage(reason));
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
    enabled: tiers && editable && focused,
    items: tiers ? draft.items : noTierItems, ranks: draft.ranks, onSelect: setSelectedId,
    onChange: items => update({ items }),
  });
  const selected = selectedId ? draft.items.find(entry => entry.movie.id === selectedId) : undefined;
  const position = selected && getRankPosition(draft.items, selected);
  const isDefault = board && "isDefault" in board && board.isDefault;
  if (!board && !isNew) return (
    <View style={styles.content}>
      {error ? <>
        <Text style={styles.muted}>{error}</Text>
        <Action label={t("다시 시도")} onPress={() => { setError(""); setAttempt(count => count + 1); }} />
        {pending && <Action secondary label={t("초안을 비공개 사본으로 열기")} onPress={() => {
          const copyKey = randomUUID();
          memberDrafts.retain({ ...pending, key: copyKey, boardId: "new", conflicted: true });
          memberDrafts.discard(draftKey);
          navigation.setParams({ id: "new", draftKey: copyKey });
        }} />}
      </> : <ActivityIndicator color="#ff4b21" />}
    </View>
  );
  const header = (
    <View style={styles.stack}>
      {editing ? <>
        <TextInput style={styles.input} placeholder={t("제목")} accessibilityLabel={t("제목")} maxLength={60}
          value={draft.title} editable={editable} onChangeText={title => update({ title })} />
        {!tiers && <TextInput style={styles.input} placeholder={t("리스트 설명")} accessibilityLabel={t("리스트 설명")} multiline
          value={draft.description} maxLength={500} editable={editable} onChangeText={description => update({ description })} />}
        <Text style={styles.label}>{t("공개 범위")}</Text>
        {!conflicted && <View style={styles.row}>
          {(Object.keys(listVisibilityLabels) as ListVisibility[]).map(value => (
            <Chip key={value} label={t(listVisibilityLabels[value])} selected={draft.visibility === value}
              onPress={() => update({ visibility: value })} />
          ))}
        </View>}
        {conflicted ? (
          <Text accessibilityRole="alert" style={styles.muted}>
            {t("원본이 변경되거나 삭제됐어요. 편집한 내용은 나만 볼 수 있는 새 사본으로 저장할 수 있어요.")}</Text>
        ) : (
          <>
            {cancelsGroupSharing && <Text style={styles.muted}>{t("저장하면 모든 그룹에서 공유가 취소돼요.")}</Text>}
            {!tiers && draft.visibility !== "private" && (
              <Text style={styles.muted}>{t("리스트를 공유한 그룹에서는 친구가 아닌 멤버도 영화별 메모를 볼 수 있어요.")}</Text>
            )}
            {!tiers && board?.visibility === "public" && (draft.visibility !== "public" || !draft.items.length) && (
              <Text style={styles.muted}>{t("발견에 소개 중이라면 다른 회원의 저장 목록에서도 사라져요.")}</Text>
            )}
            {isDefault && <Text style={styles.muted}>{t("새로 별점을 남긴 영화도 자동으로 추가되어 선택한 공개 범위에 따라 보여요.")}</Text>}
          </>
        )}
        {guestEditing && (
          <Text style={styles.muted}>
            {guestStorage.failed
              ? t("기기에 임시 저장하지 못했어요. 편집을 마치기 전에 초안을 다시 보관해 주세요.")
              : t("이 기기에만 임시 저장해요. 계정을 연결하면 이어서 편집하고 저장할 수 있어요.")}
          </Text>
        )}
        {token && guestTransfer && (
          <Text style={styles.muted}>
            {t("저장하거나 초안을 버릴 때까지 로그인 전 원본을 기기에 보관해요. 기본 티어표가 없으면 이 표가 기본이 되고 새로 별점을 남긴 영화도 추가돼요. 공개 범위를 확인해 주세요.")}
          </Text>
        )}
        <Action disabled={saving} onPress={confirmSave} label={saveLabel()} />
        {conflicted && !isNew && (
          <Action secondary disabled={saving} label={t("초안 보관하고 최신본 열기")} onPress={openLatestAndKeepDraft} />
        )}
        <Action secondary disabled={saving} label={picking ? t("영화 선택 마치기") : t("＋ 영화 추가")} onPress={() => setPicking(!picking)} />
        {picking && editable && (
          <ListPicker ranks={tiers ? draft.ranks : undefined} items={draft.items} onAdd={addMovies} onRemove={removeMovie} />
        )}
      </> : (
        <View style={styles.row}>
          {canWrite && !saving && (viewingLatest
            ? <Chip label={t("보관한 초안 계속 편집")} onPress={reopenConflict} />
            : <Chip label={t("편집")} onPress={() => setEditing(true)} />)}
          {board && board.visibility !== "private" && (
            <Chip label={t("링크 공유")} onPress={() => {
              void Share.share({ message: origin + "/" + kind + "/" + board.id }).catch(() => showAlert(t("링크를 공유하지 못했어요.")));
            }} />
          )}
          {tiers ? (
            draft.items.some(item => item.rankId !== null) && <Chip label={t("이미지 저장")} onPress={() => setPreview(true)} />
          ) : (
            <Chip label={t("이미지 공유")} onPress={() => setPreview(true)} />
          )}
          {preview && tiers && <ListImagePreview tier={draft} origin={origin} owner={board?.ownerName} onClose={() => setPreview(false)} />}
          {preview && !tiers && <FilmListSharePreview draft={draft} origin={origin} owner={board?.ownerName} onClose={() => setPreview(false)} />}
        </View>
      )}
      {!editing && board && !ownBoard && (
        <AccountBoundary origin={origin} onMovie={movieId => navigation.push("Movie", { id: movieId })}
          onOpenList={listId => navigation.push("Lists", { kind: "lists", id: listId })}
          onOpenTier={tierId => navigation.push("Lists", { kind: "tier-lists", id: tierId })}>
          <SafetyActions name={board.ownerName}
            target={{ targetType: "profile", targetUserId: board.ownerId }}
            initialDetails={`[${kind}/${board.id}]\n`} />
          {"listed" in board && board.listed === true && (
            <Action secondary label={t("리스트 저장 및 관람률 보기")}
              onPress={() => navigation.push("Lists", { kind: "lists", discoveryId: board.id })} />
          )}
        </AccountBoundary>
      )}
      {!editing && !viewingLatest && token && board && canManageExposure(board, session?.user.id) && (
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
          <Text style={[styles.heading, styles.flex]}>{t("티어")}</Text>
          <Chip label={rankEditorOpen ? t("수정 완료") : t("티어 수정")} onPress={() => setRankEditorOpen(open => !open)} />
          {draft.ranks.length < 20 && <Chip label={t("＋ 티어 추가")} onPress={() => {
            setRankEditorOpen(true);
            update({ ranks: [...draft.ranks, { id: randomUUID(), name: t("새 등급") }] });
          }} />}
        </View>
      )}
      {editable && tiers && rankEditorOpen && (
        <View style={styles.card}>
          {draft.ranks.map((rank, index) => (
            <View key={rank.id} style={styles.row}>
              <TextInput style={[styles.input, styles.rankInput]} maxLength={30} accessibilityLabel={t("{position}번 등급 이름", { position: index + 1 })}
                value={rank.name} onChangeText={name => update({ ranks: draft.ranks.map(item => item.id === rank.id ? { ...item, name } : item) })} />
              {index > 0 && <Chip label={t("위로")} onPress={() => update({ ranks: reorder(draft.ranks, index, -1) })} />}
              {index < draft.ranks.length - 1 && <Chip label={t("아래로")} onPress={() => update({ ranks: reorder(draft.ranks, index, 1) })} />}
              {draft.ranks.length > 1 && <Chip label={t("삭제")} onPress={() => update(removeRank(draft, rank.id))} />}
            </View>
          ))}
        </View>
      )}
      {editable && selected && position && (
        <Modal transparent animationType="fade" onRequestClose={() => setSelectedId(undefined)}>
          <View style={styles.backdrop}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityLabel={t("닫기")} accessibilityRole="button"
              onPress={() => setSelectedId(undefined)} />
            <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
              style={styles.panel} contentContainerStyle={styles.card}>
              <Text style={styles.heading}>{selected.movie.title}</Text>
              {tiers ? <View style={styles.row}>
                {[...draft.ranks, { id: null, name: t("미분류") }].map(rank => (
                  <Chip key={rank.id ?? "unranked"} label={rank.name} selected={selected.rankId === rank.id}
                    onPress={() => {
                      if (selected.rankId === rank.id) return;
                      update({ items: moveTierEntry(draft.items, selected, { rankId: rank.id, slot: draft.items.length }) });
                    }} />
                ))}
              </View> : <TextInput style={styles.input} placeholder={t("영화 메모")} accessibilityLabel={t("영화 메모")} maxLength={200}
                value={selected.note} onChangeText={note => update({ items: draft.items.map(item => item === selected ? { ...item, note } : item) })} />}
              <View style={styles.row}>
                {position.index > 0 && <Chip label={t("앞으로")} onPress={() => update({ items: moveWithinRank(draft.items, selected, -1) })} />}
                {position.index < position.count - 1 && <Chip label={t("뒤로")} onPress={() => update({ items: moveWithinRank(draft.items, selected, 1) })} />}
                <Chip label={t("목록에서 빼기")} onPress={() => removeMovie(selected.movie.id)} />
              </View>
              <Text style={styles.muted}>{t("{count}편 중 {position}번째", { count: position.count, position: position.index + 1 })}</Text>
              <Action label={t("완료")} onPress={() => setSelectedId(undefined)} />
            </ScrollView>
          </View>
          <AlertHost />
        </Modal>
      )}
      {editing && <Text style={styles.muted}>{tiers
        ? t("포스터를 길게 눌러 옮기세요. 한 번 누르면 등급과 순서를 바꿀 수 있어요.")
        : t("영화를 누르면 메모와 순서를 바꿀 수 있어요.")}</Text>}
      {(!tiers || !editing) && <View style={styles.card}>
        <Text style={styles.label}>MOVIEMO　/　{draft.items.length} FILMS</Text>
        <Text style={styles.heading}>{draft.title || (tiers ? t("새 티어표") : t("새 리스트"))}</Text>
        {board && <Text style={styles.muted}>{board.ownerName} · {t(listVisibilityLabels[draft.visibility])}</Text>}
        {Boolean(draft.description) && <Text style={styles.muted}>{draft.description}</Text>}
      </View>}
    </View>
  );
  const deleteAction = canWrite && !editing && !isDefault && !viewingLatest ? (
    <Action secondary disabled={saving} label={tiers ? t("티어표 삭제") : t("리스트 삭제")}
      onPress={() => showAlert(t("정말 삭제할까요?"), draft.title, [
        { text: t("취소"), style: "cancel" }, { text: t("삭제"), style: "destructive", onPress: remove },
      ])} />
  ) : undefined;
  if (!tiers) return (
    <FilmListGallery header={header} footer={deleteAction} items={draft.items} origin={origin}
      onPress={id => editing ? setSelectedId(id) : navigation.push("Movie", { id })} />
  );
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content}
      {...tierDrag.scrollProps}>
      {header}
      <TierBoard drag={tierDrag} origin={origin} disabled={saving} onDetails={id => navigation.push("Movie", { id })} />
      {deleteAction}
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
  stack: { gap: 14 },
  rankInput: { minWidth: 100, flexGrow: 1 },
  rankPreview: {
    minWidth: 30, maxWidth: "100%", paddingVertical: 6, paddingHorizontal: 8, borderRadius: 6,
    color: "#292929", fontSize: 13, fontWeight: "800", textAlign: "center",
  },
}));
