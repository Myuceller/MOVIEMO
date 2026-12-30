"use client";

import { SlidingGroup } from "@/components/ui/sliding-group";
import { useI18n } from "@moviemo/i18n/client";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ImageDown } from "lucide-react";
import { BackIcon } from "@/components/ui/back-icon";
import { trackFeature } from "@/lib/analytics/events";
import { getShareOrigin } from "@/lib/site-url";
import { listStoredKeys, readStoredValue, removeStoredValue } from "@/lib/browser-storage";
import { TierListCardsSkeleton, TierListsHeading } from "./list-loading";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmLog } from "@/lib/scene-store";
import { requestTierLists, TierListRequestError } from "@/lib/api/tier-lists";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { newId } from "@/lib/id";
import { defaultListContainsGuestDraft, guestTierDraftReturnPath, isGuestTierDraftId, readGuestTierDraft, removeGuestTierDraft, saveGuestTierDraft } from "@/lib/tier-guest-draft";
import { createDefaultTierListContent } from "@/lib/default-tier-list";
import {
  buildTierListSaveRequest,
  draftStorageKey,
  getTierListEditorDraft,
  isPreviousTierDraft,
  type SavedTierListDraft,
} from "@/lib/tier-list-draft";
import { listVisibilityLabels, type ListVisibility } from "@/types/film-list";
import { defaultTierListRanks, type TierList, type TierListContent, type TierListSummary } from "@/types/tier-list";
import { FilmListMoviePicker } from "./film-lists";
import { TierListBoard } from "./tier-list-board";
import styles from "./topic-tier-lists.module.css";

const TierImageDialog = dynamic(() => import("./tier-image-dialog").then(module => module.TierImageDialog));
const emptyList = (): TierListContent => ({
  title: "",
  visibility: "private",
  ranks: defaultTierListRanks.map(rank => ({
    ...rank
  })),
  items: []
});
type RecentlyOpenedTierList = {
  list: TierList;
  watchedLogs: FilmLog[];
};

function readSavedDraft(storageKey: string): SavedTierListDraft | null {
  try {
    const stored = readStoredValue(sessionStorage, storageKey);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as SavedTierListDraft;
    if (!parsed?.draftList || typeof parsed.draftList.title !== "string" ||
        !Array.isArray(parsed.draftList.ranks) || !Array.isArray(parsed.draftList.items)) return null;
    return { draftList: parsed.draftList, activeList: parsed.activeList ?? null, storageKey };
  } catch {
    return null;
  }
}

function readAccountDrafts(userId: string): SavedTierListDraft[] {
  try {
    const keyPrefix = draftStorageKey(userId);
    return listStoredKeys(Object.keys(sessionStorage), keyPrefix)
      .map(readSavedDraft)
      .filter((draft) => draft !== null);
  } catch {
    return [];
  }
}

function saveDraftToSession(storageKey: string, draft: SavedTierListDraft | null) {
  try {
    if (draft) {
      sessionStorage.setItem(storageKey, JSON.stringify(draft));
    } else {
      removeStoredValue(sessionStorage, storageKey);
    }
    return true;
  } catch {
    // Storage can be unavailable or full; the open editor still retains its state.
    return false;
  }
}

function persistEditorDraft(draft: SavedTierListDraft): boolean {
  if (!draft.guestDraftId) return draft.storageKey ? saveDraftToSession(draft.storageKey, draft) : false;
  try {
    return saveGuestTierDraft(localStorage, draft.guestDraftId, draft.draftList);
  } catch {
    return false;
  }
}

function removeGuestDraft(draftId: string) {
  try {
    removeGuestTierDraft(localStorage, draftId);
  } catch {
    // A blocked browser storage must not interfere with an already saved list.
  }
}

function clearGuestDraftFromUrl(draftId: string) {
  const url = new URL(window.location.href);
  if (url.searchParams.get("guestDraft") !== draftId) return;
  url.searchParams.delete("guestDraft");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function toTierListSummary(list: TierList): TierListSummary {
  return {
    id: list.id,
    isDefault: list.isDefault,
    title: list.title,
    visibility: list.visibility,
    ranks: list.ranks,
    revision: list.revision,
    movieCount: list.items.length,
  };
}

function TierListCard({ title, description, ranks, isOpening, onOpen }: {
  title: string;
  description: string;
  ranks: TierListContent["ranks"];
  isOpening: boolean;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const previewColors = ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea", "#ded6ef", "#e5dce0"];
  return (
    <button className={styles.card} type="button" disabled={isOpening} onClick={onOpen}>
      <div className={styles.cardHeader}>
        <strong>{title}</strong>
        {isOpening
          ? <LoadingIndicator size="small" label={t("불러오는 중…")} />
          : <span>{description}</span>}
      </div>
      <div className={styles.preview} aria-hidden="true">
        {ranks.slice(0, previewColors.length).map((rank, index) => (
          <i key={rank.id} title={rank.name} style={{ backgroundColor: previewColors[index] }}>{rank.name}</i>
        ))}
      </div>
    </button>
  );
}

export function TopicTierLists({
  userId,
  watchedMovies,
  watchedLogs,
  registerGuestLoginHandler,
}: {
  userId: string;
  watchedMovies: ArchiveMovie[];
  watchedLogs: FilmLog[];
  registerGuestLoginHandler?: (handler: ((sameTab: boolean) => string | null) | null) => void;
}) {
  const { t } = useI18n();
  const [lists, setLists] = useState<TierListSummary[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [listLoadError, setListLoadError] = useState("");
  const [error, setError] = useState("");
  const [activeList, setActiveList] = useState<TierList | null>(null);
  const [draftList, setDraftList] = useState<TierListContent | null>(null);
  const [selectedRankId, setSelectedRankId] = useState<string | null>(null);
  const [openingListId, setOpeningListId] = useState<string | null>(null);
  const detailRequestRef = useRef<AbortController | null>(null);
  const recentlyOpenedListRef = useRef<RecentlyOpenedTierList | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [hasSaveConflict, setSaveConflict] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const [isImageDialogOpen, setImageDialogOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [manualShareLink, setManualShareLink] = useState("");
  const [isDraftStorageUnavailable, setDraftStorageUnavailable] = useState(false);
  const [guestDraftId, setGuestDraftId] = useState<string | null>(null);
  const [draftStorageKeyInUse, setDraftStorageKeyInUse] = useState<string | null>(null);
  const [resumableDrafts, setResumableDrafts] = useState<SavedTierListDraft[]>([]);
  const currentDraftRef = useRef<SavedTierListDraft | null>(null);
  const saveInProgressRef = useRef(false);
  const isTransferringToLoginRef = useRef(false);
  const isRefreshingOpenedList = activeList !== null && openingListId === activeList.id;
  const isEditorBusy = isSaving || (draftList !== null && isRefreshingOpenedList);
  const isPreviousDraft = !!draftList && (hasSaveConflict || isPreviousTierDraft(activeList, lists));
  const hasUnsavedChanges = useMemo(() => {
    if (!draftList) return false;
    if (!activeList || isPreviousDraft) return true;
    if (draftList.title !== activeList.title || draftList.visibility !== activeList.visibility) return true;
    return (draftList.ranks !== activeList.ranks && JSON.stringify(draftList.ranks) !== JSON.stringify(activeList.ranks))
      || (draftList.items !== activeList.items && JSON.stringify(draftList.items) !== JSON.stringify(activeList.items));
  }, [activeList, draftList, isPreviousDraft]);

  useEffect(() => {
    if (!draftList || (!draftStorageKeyInUse && !guestDraftId)) return;
    if (!hasUnsavedChanges) {
      if (currentDraftRef.current && draftStorageKeyInUse) saveDraftToSession(draftStorageKeyInUse, null);
      currentDraftRef.current = null;
      return;
    }
    const draft = {
      draftList,
      activeList,
      guestDraftId: guestDraftId ?? undefined,
      storageKey: draftStorageKeyInUse ?? undefined,
    };
    currentDraftRef.current = draft;
    const timer = window.setTimeout(() => {
      if (currentDraftRef.current === draft) setDraftStorageUnavailable(!persistEditorDraft(draft));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draftList, activeList, draftStorageKeyInUse, hasUnsavedChanges, guestDraftId]);

  useEffect(() => {
    return () => {
      detailRequestRef.current?.abort();
      if (currentDraftRef.current) persistEditorDraft(currentDraftRef.current);
    };
  }, [userId]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (isTransferringToLoginRef.current) return;
      if (currentDraftRef.current) persistEditorDraft(currentDraftRef.current);
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [hasUnsavedChanges]);
  const resumeGuestDraft = useEffectEvent((draft: SavedTierListDraft) => openDraft(draft));

  useEffect(() => {
    let isMounted = true;
    queueMicrotask(() => {
      if (!isMounted) return;
      const accountDrafts = userId ? readAccountDrafts(userId) : [];
      const incomingDraftId = new URL(window.location.href).searchParams.get("guestDraft");
      if (incomingDraftId && isGuestTierDraftId(incomingDraftId)) {
        try {
          const guestDraft = readGuestTierDraft(localStorage, incomingDraftId);
          if (guestDraft) {
            const draft = { draftList: guestDraft, activeList: null, guestDraftId: incomingDraftId };
            accountDrafts.unshift(draft);
            const url = new URL(window.location.href);
            if (userId && !isLoading && !listLoadError && url.searchParams.get("resumeTier") === "1") {
              url.searchParams.delete("resumeTier");
              window.history.replaceState(window.history.state, "", url);
              resumeGuestDraft(draft);
            }
          } else {
            setError(t("이 브라우저에서 작성한 초안을 찾지 못했어요. 처음 작성한 브라우저에서 열어 주세요."));
          }
        } catch {
          setError(t("브라우저 저장소를 사용할 수 없어 초안을 불러오지 못했어요."));
        }
      }
      setResumableDrafts(accountDrafts);
    });
    return () => { isMounted = false; };
  }, [userId, t, isLoading, listLoadError]);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    requestTierLists<TierListSummary[]>(userId, "?summary=1", undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setLists(result);
      setLoading(false);
    }).catch(reason => {
      if (!controller.signal.aborted) {
        setListLoadError(reason instanceof Error ? reason.message : t("티어표 목록을 불러오지 못했어요."));
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [userId, reload, t]);
  function handleBoardChange(content: TierListContent) {
    if (selectedRankId && !content.ranks.some(rank => rank.id === selectedRankId)) {
      setSelectedRankId(null);
    }
    setDraftList(content);
  }

  function addMovies(movies: ArchiveMovie[]) {
    if (!draftList) return;
    const existingIds = new Set(draftList.items.map(item => item.movie.id));
    setDraftList({
      ...draftList,
      items: [...draftList.items, ...movies.filter(movie => !existingIds.has(movie.id)).map(movie => ({
        movie,
        rankId: selectedRankId
      }))]
    });
  }

  function toggleCandidateMovie(movie: ArchiveMovie) {
    if (!draftList) return;
    if (draftList.items.some((item) => item.movie.id === movie.id)) {
      setDraftList({
        ...draftList,
        items: draftList.items.filter((item) => item.movie.id !== movie.id),
      });
      return;
    }
    addMovies([movie]);
  }

  async function save() {
    if (saveInProgressRef.current) return;
    if (!draftList || !draftList.title.trim() || draftList.ranks.some(rank => !rank.name.trim())) {
      setError(t("제목과 등급 이름을 입력해 주세요."));
      return;
    }
    saveInProgressRef.current = true;
    setSaving(true);
    setError("");
    try {
      const shouldCreateDefault = !!guestDraftId && !defaultList;
      const { path, method, body } = buildTierListSaveRequest({
        activeList,
        draftList,
        isPreviousDraft,
        shouldCreateDefault,
      });
      const list = await requestTierLists<TierList>(userId, path, { method, body });
      setLists(previous => [toTierListSummary(list), ...previous.filter(item => item.id !== list.id)]);
      if (shouldCreateDefault && !defaultListContainsGuestDraft(list, draftList)) {
        throw new Error(t("다른 기기에서 기본 티어표가 만들어졌어요. 작성한 내용은 새 티어표로 저장해 주세요."));
      }
      trackFeature(method === "PUT" ? "tier_list_updated" : "tier_list_created");
      recentlyOpenedListRef.current = { list, watchedLogs };
      clearCurrentDraft();
      setActiveList(list);
      setDraftList(null);
    } catch (reason) {
      if (activeList && !isPreviousDraft && reason instanceof TierListRequestError && reason.status === 409) {
        setSaveConflict(true);
        return;
      }
      setError(reason instanceof Error ? reason.message : t("저장하지 못했어요."));
    } finally {
      saveInProgressRef.current = false;
      setSaving(false);
    }
  }
  async function remove() {
    if (!activeList || isRefreshingOpenedList) return;
    if (!window.confirm(t("‘{title}’ 티어리스트를 삭제할까요?", { title: activeList.title }))) return;
    setSaving(true);
    setError("");
    try {
      await requestTierLists(userId, `/${activeList.id}`, {
        method: "DELETE",
        body: {
          revision: activeList.revision
        }
      });
      trackFeature("tier_list_deleted");
      if (recentlyOpenedListRef.current?.list.id === activeList.id) recentlyOpenedListRef.current = null;
      setLists(previous => previous.filter(list => list.id !== activeList.id));
      setActiveList(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("삭제하지 못했어요."));
    } finally {
      setSaving(false);
    }
  }
  async function copyShareLink() {
    if (!activeList || isRefreshingOpenedList) return;
    const shareLink = `${getShareOrigin(window.location.origin)}/tier-lists/${activeList.id}`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(shareLink);
      trackFeature("tier_list_link_copied");
      setManualShareLink("");
      setCopied(true);
    } catch {
      setManualShareLink(shareLink);
      setError(t("아래 링크를 선택해서 직접 복사해 주세요."));
    }
  }
  const prepareGuestLogin = useCallback((sameTab: boolean): string | null => {
    if (!draftList) return null;
    try {
      const draftId = guestDraftId ?? newId();
      if (!saveGuestTierDraft(localStorage, draftId, draftList)) {
        setError(t("초안을 이 브라우저에 보관하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요."));
        return null;
      }
      const returnPath = guestTierDraftReturnPath(draftId);
      if (!returnPath) throw new Error("Invalid draft id");
      window.history.replaceState(window.history.state, "", returnPath);
      isTransferringToLoginRef.current = sameTab;
      const destination = new URL(returnPath, window.location.origin);
      destination.searchParams.set("resumeTier", "1");
      return destination.pathname + destination.search + destination.hash;
    } catch {
      isTransferringToLoginRef.current = false;
      setError(t("초안을 이 브라우저에 보관하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요."));
      return null;
    }
  }, [draftList, guestDraftId, t]);
  useEffect(() => {
    if (userId || !draftList || !registerGuestLoginHandler) return;
    registerGuestLoginHandler(prepareGuestLogin);
    return () => registerGuestLoginHandler(null);
  }, [userId, draftList, prepareGuestLogin, registerGuestLoginHandler]);
  function continueToLogin() {
    const returnPath = prepareGuestLogin(true);
    if (returnPath) window.location.assign(loginHref(returnPath));
  }
  const defaultList = lists.find((list) => list.isDefault);
  function cancelOpeningList() {
    detailRequestRef.current?.abort();
    detailRequestRef.current = null;
    setOpeningListId(null);
  }

  function clearCurrentDraft() {
    currentDraftRef.current = null;
    if (guestDraftId) {
      removeGuestDraft(guestDraftId);
      clearGuestDraftFromUrl(guestDraftId);
      setResumableDrafts((drafts) => drafts.filter((draft) => draft.guestDraftId !== guestDraftId));
    }
    if (draftStorageKeyInUse) {
      saveDraftToSession(draftStorageKeyInUse, null);
      setResumableDrafts((drafts) => drafts.filter((draft) => draft.storageKey !== draftStorageKeyInUse));
    }
    setGuestDraftId(null);
    setDraftStorageKeyInUse(null);
  }

  function openDraft(draft: SavedTierListDraft) {
    cancelOpeningList();
    setError("");
    setSaveConflict(false);
    setSelectedRankId(null);
    setDraftStorageUnavailable(false);
    setDraftStorageKeyInUse(draft.storageKey ?? null);
    setGuestDraftId(draft.guestDraftId ?? null);
    setActiveList(draft.activeList);
    setDraftList(draft.draftList);
  }

  function startNewTierList() {
    openDraft({
      draftList: emptyList(),
      activeList: null,
      storageKey: `${draftStorageKey(userId)}:new:${newId()}`,
    });
  }

  function editOpenedList() {
    if (!activeList || isRefreshingOpenedList) return;
    openDraft(getTierListEditorDraft(activeList, resumableDrafts));
  }

  async function openLatestAndKeepDraft() {
    if (!activeList || !draftList || !draftStorageKeyInUse || isEditorBusy) return;
    const draft = { activeList, draftList, storageKey: draftStorageKeyInUse };
    if (!persistEditorDraft(draft)) {
      setDraftStorageUnavailable(true);
      return;
    }
    setResumableDrafts((drafts) => [
      draft,
      ...drafts.filter((entry) => entry.storageKey !== draft.storageKey),
    ]);
    recentlyOpenedListRef.current = null;
    const didOpen = await openSavedTierList(toTierListSummary(activeList));
    if (didOpen) {
      currentDraftRef.current = null;
      setDraftStorageKeyInUse(null);
      setDraftList(null);
      setSaveConflict(false);
    }
  }

  function startGuestRatingTierList() {
    const draftList = createDefaultTierListContent(watchedMovies, watchedLogs);
    try {
      const draftId = newId();
      const returnPath = guestTierDraftReturnPath(draftId);
      if (!returnPath || !saveGuestTierDraft(localStorage, draftId, draftList)) {
        throw new Error("Draft storage unavailable");
      }
      window.history.replaceState(window.history.state, "", returnPath);
      openDraft({ draftList, activeList: null, guestDraftId: draftId });
    } catch {
      openDraft({ draftList, activeList: null });
      setDraftStorageUnavailable(true);
    }
  }

  async function openSavedTierList(summary: TierListSummary | null) {
    cancelOpeningList();
    const controller = new AbortController();
    detailRequestRef.current = controller;
    setOpeningListId(summary?.id ?? "default");
    setError("");
    setCopied(false);
    setManualShareLink("");

    const recentlyOpened = recentlyOpenedListRef.current;
    const canShowRecentList = summary && recentlyOpened
      && recentlyOpened.list.id === summary.id
      && recentlyOpened.list.ownerId === userId
      && recentlyOpened.list.revision === summary.revision
      && (!summary.isDefault || recentlyOpened.watchedLogs === watchedLogs);
    const recentList = canShowRecentList ? recentlyOpened.list : null;
    if (recentList) setActiveList(recentList);

    try {
      const list = summary
        ? await requestTierLists<TierList>(userId, `/${summary.id}`, undefined, controller.signal)
        : await requestTierLists<TierList>(userId, "/default", {
            method: "POST",
            body: createDefaultTierListContent(watchedMovies, watchedLogs),
          }, controller.signal);
      if (controller.signal.aborted) return false;
      recentlyOpenedListRef.current = { list, watchedLogs };
      const updatedSummary = toTierListSummary(list);
      setLists((previous) => previous.some((entry) => entry.id === list.id)
        ? previous.map((entry) => entry.id === list.id ? updatedSummary : entry)
        : [updatedSummary, ...previous]);
      if (!recentList || recentList.revision !== list.revision) setActiveList(list);
      return true;
    } catch (reason) {
      if (!controller.signal.aborted) {
        if (recentlyOpenedListRef.current?.list.id === summary?.id) recentlyOpenedListRef.current = null;
        if (recentList) setActiveList(null);
        setError(reason instanceof Error ? reason.message : t("선택한 티어표를 불러오지 못했어요."));
      }
      return false;
    } finally {
      if (detailRequestRef.current === controller) {
        detailRequestRef.current = null;
        setOpeningListId(null);
      }
    }
  }
  function returnToTierLists() {
    if (hasUnsavedChanges && !window.confirm(t("작성 중인 내용을 버리고 목록으로 돌아갈까요?"))) return;
    cancelOpeningList();
    clearCurrentDraft();
    setImageDialogOpen(false);
    setDraftList(null);
    setActiveList(null);
    setError("");
  }

  const hasRankedMovies = activeList?.items.some(item => item.rankId !== null) ?? false;
  const hasPreviousDraft = activeList && resumableDrafts.some((draft) =>
    draft.activeList?.id === activeList.id && draft.activeList.revision !== activeList.revision
  );

  function getSaveLabel() {
    if (isPreviousDraft) return t("비공개 사본 저장");
    if (activeList) return t("변경사항 저장");
    if (guestDraftId && defaultList) return t("새 티어표로 저장");
    if (guestDraftId) return t("내 별점 티어표로 저장");
    return t("티어리스트 만들기");
  }

  if (!activeList && !draftList) {
    const canOpenLists = !userId || (!isLoading && !listLoadError);
    const ratedMovieCount = defaultList?.movieCount ?? watchedLogs.filter((log) => log.rating !== null || log.tier).length;
    return (
      <div className={styles.root}>
        <TierListsHeading showCreate={!!userId} onCreate={canOpenLists ? startNewTierList : undefined} />
        {error && <p className={styles.error} role="alert">{error}</p>}
        {userId && isLoading && <TierListCardsSkeleton />}
        {listLoadError && (
          <div className={styles.error} role="alert">
            {listLoadError}
            <button type="button" onClick={() => {
              setListLoadError("");
              setLoading(true);
              setReload((value) => value + 1);
            }}>{t("다시 시도")}</button>
          </div>
        )}
        {canOpenLists && <div className={styles.cards}>
          {(userId || resumableDrafts.length === 0) && (
            <TierListCard
              title={defaultList?.title ?? t("내 별점 티어표")}
              description={t("{count}편", { count: ratedMovieCount })}
              ranks={defaultList?.ranks ?? defaultTierListRanks}
              isOpening={openingListId === (defaultList?.id ?? "default")}
              onOpen={userId ? () => void openSavedTierList(defaultList ?? null) : startGuestRatingTierList}
            />
          )}
          {lists.filter((list) => !list.isDefault).map((list) => (
            <TierListCard
              key={list.id}
              title={list.title}
              description={t("{visibility} · {count}편", { visibility: t(listVisibilityLabels[list.visibility]), count: list.movieCount })}
              ranks={list.ranks}
              isOpening={openingListId === list.id}
              onOpen={() => void openSavedTierList(list)}
            />
          ))}
          {resumableDrafts.map((draft) => (
            <TierListCard
              key={draft.guestDraftId ?? draft.storageKey}
              title={draft.draftList.title.trim() || t("제목 없는 티어표")}
              description={isPreviousTierDraft(draft.activeList, lists)
                ? t("이전 초안 · 사본 편집")
                : t("초안 · 이어서 편집")}
              ranks={draft.draftList.ranks}
              isOpening={false}
              onOpen={() => openDraft(draft)}
            />
          ))}
        </div>}
        {!userId && <p>{t("먼저 티어표를 만들어 보세요. 로그인하면 계정에 저장할 수 있어요.")}</p>}
      </div>
    );
  }

  return <div className={styles.root}>
    <button type="button" className={styles.back} disabled={isEditorBusy} onClick={returnToTierLists}>
      {isRefreshingOpenedList && !draftList
        ? <LoadingIndicator size="small" compact label={t("티어표를 새로 불러오는 중…")} />
        : <BackIcon />}  {t("내 티어표")}</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {draftList ? <fieldset className={styles.editor} disabled={isEditorBusy}>
      {isDraftStorageUnavailable && <p role="alert" className={styles.error}>{t("임시 저장을 사용할 수 없어 화면을 벗어나면 작성 중인 내용이 사라질 수 있어요.")}</p>}
      <div className={styles.editorMeta}>
        <label>
          {t("티어표 이름")}<input
            value={draftList.title}
            maxLength={60}
            placeholder={t("예: 2026 한국영화")}
            onChange={(event) => setDraftList({ ...draftList, title: event.target.value })}
          />
        </label>
        <label>
          {t("공개 범위")}<select
            disabled={isPreviousDraft}
            value={isPreviousDraft ? "private" : draftList.visibility}
            onChange={(event) => setDraftList({
              ...draftList,
              visibility: event.target.value as ListVisibility,
            })}
          >
            {Object.entries(listVisibilityLabels).map(([value, label]) => (
              <option key={value} value={value}>{t(label)}</option>
            ))}
          </select>
        </label>
      </div>
      {isPreviousDraft && (
        <p className={styles.autoNotice}>{t("이전 초안을 편집하고 있어요. 저장하면 나만 볼 수 있는 새 티어표가 만들어져요.")}</p>
      )}
      {activeList?.isDefault && !isPreviousDraft && <p className={styles.autoNotice}>{t("새로 별점을 남긴 영화는 이 티어표에 자동으로 추가되며, 선택한 공개 범위에 따라 보입니다.")}</p>}
      {!userId && <p className={styles.autoNotice}>{t("로그인하면 이 브라우저에서 작성한 티어표를 이어서 저장할 수 있어요.")}</p>}
      {!!userId && guestDraftId && <p className={styles.autoNotice} role="status">{t("로그인 전에 작성한 티어표를 불러왔어요.")} {defaultList ? t("기존 기본 티어표는 그대로 두고 새 티어표로 저장합니다.") : t("저장하면 내 별점 티어표로 사용할 수 있어요.")}</p>}
      <TierListBoard content={draftList} editable={!isEditorBusy} onChange={handleBoardChange} />
      <div className={styles.sectionHeading}>
        <div>
          <h3>{t("영화 추가")} <span>{t("{count}편", { count: draftList.items.length })}</span></h3>
          <p>{t("포스터를 누르면 선택한 등급에 바로 담겨요.")}</p>
        </div>
      </div>
      <SlidingGroup className={styles.rankPicker} label={t("영화를 담을 등급")} value={selectedRankId}>
        <button type="button" aria-pressed={selectedRankId === null} onClick={() => setSelectedRankId(null)}>{t("미분류")}</button>
        {draftList.ranks.map(rank => <button type="button" key={rank.id} aria-pressed={selectedRankId === rank.id} onClick={() => setSelectedRankId(rank.id)}>{rank.name || t("이름 없는 등급")}</button>)}
      </SlidingGroup>
      <FilmListMoviePicker
        standalone
        watchedMovies={watchedMovies}
        watchedLogs={watchedLogs}
        selected={draftList.items.map((item) => item.movie.id)}
        onAdd={addMovies}
        onToggle={toggleCandidateMovie}
      />
      {isPreviousDraft && (
        <p role="alert" className={styles.autoNotice}>
          {t("원본이 바뀌었거나 삭제되어 변경사항을 반영할 수 없어요. 최신본을 열어도 이 초안은 이 탭의 내 티어표에 남아요.")}</p>
      )}
      <div className={styles.actions}>
        {isPreviousDraft && (
          <button className={styles.secondary} type="button" onClick={openLatestAndKeepDraft}>
            {isRefreshingOpenedList
              ? <LoadingIndicator size="small" label={t("최신본 불러오는 중…")} />
              : t("초안 보관하고 최신본 열기")}
          </button>
        )}
        {userId ? (
          <button className={styles.primary} type="button" onClick={() => void save()}>
            {isSaving
              ? <LoadingIndicator size="small" label={t("저장 중…")} />
              : getSaveLabel()}
          </button>
        ) : (
          <button className={styles.primary} type="button" onClick={continueToLogin}>{t("로그인하고 이어서 저장하기")}</button>
        )}
      </div>
    </fieldset> : activeList && <>
      <div className={styles.heading}>
        <div>
          <h2>{activeList.title}</h2>
          <p>{t(listVisibilityLabels[activeList.visibility])} · {t("{count}편", { count: activeList.items.length })}</p>
        </div>
        <div className={styles.actions} aria-busy={isRefreshingOpenedList}>
          <button type="button" className={styles.secondary} disabled={isRefreshingOpenedList} onClick={editOpenedList}>{t("편집")}</button>
          {hasRankedMovies && (
            <button type="button" className={styles.secondary} disabled={isRefreshingOpenedList} onClick={() => setImageDialogOpen(true)}>
              <ImageDown size={16} aria-hidden="true" />{t("이미지 저장")}
            </button>
          )}
          {activeList.visibility !== "private" && (
            <button type="button" className={styles.secondary} disabled={isRefreshingOpenedList} onClick={() => void copyShareLink()}>
              {isCopied ? t("복사됨") : t("링크 복사")}
            </button>
          )}
          {!activeList.isDefault && (
            <button type="button" className={styles.secondary} disabled={isSaving || isRefreshingOpenedList} onClick={() => void remove()}>{t("삭제")}</button>
          )}
        </div>
      </div>
      {hasPreviousDraft && !isRefreshingOpenedList && (
        <p className={styles.autoNotice}>
          {t("편집하면 최신본이 열려요. 이전 초안은 내 티어표에서 별도로 열어 사본으로 저장할 수 있어요.")}
        </p>
      )}
      {manualShareLink && (
        <label className={styles.shareLink}>{t("공유 링크")}<input readOnly value={manualShareLink} onFocus={(event) => event.currentTarget.select()} /></label>
      )}
      <TierListBoard content={activeList} />
      {isImageDialogOpen && (
        <TierImageDialog content={activeList} userName={activeList.ownerName} onClose={() => setImageDialogOpen(false)} />
      )}
    </>}
  </div>;
}
