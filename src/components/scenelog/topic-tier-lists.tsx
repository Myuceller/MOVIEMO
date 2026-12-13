"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, ArrowLeft } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmLog } from "@/lib/scene-store";
import { requestTierLists } from "@/lib/api/tier-lists";
import { loginHref } from "@/lib/supabase/auth-return-path";
import { newId } from "@/lib/id";
import { defaultListContainsGuestDraft, guestTierDraftReturnPath, isGuestTierDraftId, readGuestTierDraft, removeGuestTierDraft, saveGuestTierDraft } from "@/lib/tier-guest-draft";
import { createDefaultTierListContent } from "@/lib/default-tier-list";
import { listVisibilityLabels, type ListVisibility } from "@/types/film-list";
import { defaultTierListRanks, type TierList, type TierListContent } from "@/types/tier-list";
import { FilmListMoviePicker } from "./film-lists";
import { TierListBoard } from "./tier-list-board";
import styles from "./topic-tier-lists.module.css";
const emptyList = (): TierListContent => ({
  title: "",
  visibility: "private",
  ranks: defaultTierListRanks.map(rank => ({
    ...rank
  })),
  items: []
});
type SavedTierListDraft = {
  draftList: TierListContent;
  activeList: TierList | null;
  guestDraftId?: string;
};

function draftStorageKey(userId: string) {
  return `scenelog:tier-list-draft:${userId}`;
}

function readSavedDraft(userId: string): SavedTierListDraft | null {
  try {
    const stored = sessionStorage.getItem(draftStorageKey(userId));
    if (!stored) return null;
    const parsed = JSON.parse(stored) as SavedTierListDraft;
    if (!parsed?.draftList || typeof parsed.draftList.title !== "string" ||
        !Array.isArray(parsed.draftList.ranks) || !Array.isArray(parsed.draftList.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveDraftToSession(userId: string, draft: SavedTierListDraft | null) {
  try {
    if (draft) sessionStorage.setItem(draftStorageKey(userId), JSON.stringify(draft));
    else sessionStorage.removeItem(draftStorageKey(userId));
    return true;
  } catch {
    // Storage can be unavailable or full; the open editor still retains its state.
    return false;
  }
}

function persistEditorDraft(userId: string, draft: SavedTierListDraft): boolean {
  if (!draft.guestDraftId) return saveDraftToSession(userId, draft);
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

function nextRankId(ranks: TierListContent["ranks"]) {
  const existingIds = new Set(ranks.map(rank => rank.id));
  let number = 1;
  while (existingIds.has(`rank-${number}`)) number += 1;
  return `rank-${number}`;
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
  const [lists, setLists] = useState<TierList[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeList, setActiveList] = useState<TierList | null>(null);
  const [draftList, setDraftList] = useState<TierListContent | null>(null);
  const [selectedRankId, setSelectedRankId] = useState<string | null>(null);
  const [isOpeningDefault, setOpeningDefault] = useState(false);
  const openingDefaultRef = useRef(false);
  const [isSaving, setSaving] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const [reload, setReload] = useState(0);
  const [manualShareLink, setManualShareLink] = useState("");
  const [isDraftStorageUnavailable, setDraftStorageUnavailable] = useState(false);
  const [guestDraftId, setGuestDraftId] = useState<string | null>(null);
  const currentDraftRef = useRef<SavedTierListDraft | null>(null);
  const saveInProgressRef = useRef(false);
  const isTransferringToLoginRef = useRef(false);
  const hasUnsavedChanges = !!draftList && (!activeList || JSON.stringify(draftList) !== JSON.stringify({
    title: activeList.title,
    visibility: activeList.visibility,
    ranks: activeList.ranks,
    items: activeList.items,
  }));

  useEffect(() => {
    if (!draftList || (!userId && !guestDraftId)) return;
    if (!hasUnsavedChanges) {
      currentDraftRef.current = null;
      saveDraftToSession(userId, null);
      return;
    }
    currentDraftRef.current = { draftList, activeList, ...(guestDraftId ? { guestDraftId } : {}) };
    const timer = window.setTimeout(() => {
      if (currentDraftRef.current) setDraftStorageUnavailable(!persistEditorDraft(userId, currentDraftRef.current));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draftList, activeList, userId, hasUnsavedChanges, guestDraftId]);

  useEffect(() => {
    return () => {
      if (currentDraftRef.current) persistEditorDraft(userId, currentDraftRef.current);
    };
  }, [userId]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (isTransferringToLoginRef.current) return;
      if (currentDraftRef.current) persistEditorDraft(userId, currentDraftRef.current);
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [hasUnsavedChanges, userId]);
  useEffect(() => {
    if (userId) return;
    const incomingDraftId = new URL(window.location.href).searchParams.get("guestDraft");
    if (!incomingDraftId) return;
    let incomingDraft: TierListContent | null = null;
    try {
      incomingDraft = readGuestTierDraft(localStorage, incomingDraftId);
    } catch {
      queueMicrotask(() => setError("브라우저 저장소를 사용할 수 없어 초안을 불러오지 못했어요."));
      return;
    }
    if (!incomingDraft) {
      if (isGuestTierDraftId(incomingDraftId)) queueMicrotask(() => setError("이 브라우저에서 작성한 초안을 찾지 못했어요. 처음 작성한 브라우저에서 열어 주세요."));
      return;
    }
    let isMounted = true;
    queueMicrotask(() => {
      if (!isMounted) return;
      setGuestDraftId(incomingDraftId);
      setDraftList(incomingDraft);
    });
    return () => { isMounted = false; };
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    requestTierLists<TierList[]>(userId, "", undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setLists(result);
      const incomingDraftId = new URL(window.location.href).searchParams.get("guestDraft");
      let incomingDraft: TierListContent | null = null;
      try {
        if (incomingDraftId) incomingDraft = readGuestTierDraft(localStorage, incomingDraftId);
      } catch {
        // Other saved account drafts remain available when local storage is blocked.
      }
      if (incomingDraft && incomingDraftId) {
        currentDraftRef.current = { draftList: incomingDraft, activeList: null, guestDraftId: incomingDraftId };
        setGuestDraftId(incomingDraftId);
        setDraftList(incomingDraft);
        setActiveList(null);
      } else {
        const savedDraft = readSavedDraft(userId);
        if (savedDraft) {
          currentDraftRef.current = savedDraft;
          setDraftList(savedDraft.draftList);
          setActiveList(savedDraft.activeList);
        }
      }
      setLoading(false);
      setError(incomingDraftId && isGuestTierDraftId(incomingDraftId) && !incomingDraft
        ? "이 브라우저에서 로그인 전 초안을 찾지 못했어요. 처음 작성한 브라우저에서 열어 주세요."
        : "");
    }).catch(reason => {
      if (!controller.signal.aborted) {
        setError(reason.message);
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [userId, reload]);
  function addMovies(movies: ArchiveMovie[]) {
    if (!draftList) return;
    const existingIds = new Set(draftList.items.map(item => item.movie.id));
    const targetRankId = draftList.ranks.some(rank => rank.id === selectedRankId) ? selectedRankId : null;
    setDraftList({
      ...draftList,
      items: [...draftList.items, ...movies.filter(movie => !existingIds.has(movie.id)).map(movie => ({
        movie,
        rankId: targetRankId
      }))]
    });
  }
  async function save() {
    if (saveInProgressRef.current) return;
    if (!draftList || !draftList.title.trim() || draftList.ranks.some(rank => !rank.name.trim())) {
      setError("제목과 등급 이름을 입력해 주세요.");
      return;
    }
    saveInProgressRef.current = true;
    setSaving(true);
    setError("");
    try {
      const shouldCreateDefault = !!guestDraftId && !defaultList;
      const requestPath = activeList ? `/${activeList.id}` : shouldCreateDefault ? "/default" : "";
      const list = await requestTierLists<TierList>(userId, requestPath, {
        method: activeList ? "PUT" : "POST",
        body: activeList ? {
          content: draftList,
          revision: activeList.revision
        } : draftList
      });
      setLists(previous => [list, ...previous.filter(item => item.id !== list.id)]);
      if (shouldCreateDefault && !defaultListContainsGuestDraft(list, draftList)) {
        throw new Error("다른 기기에서 기본 티어표가 만들어졌어요. 작성한 내용은 새 티어표로 저장해 주세요.");
      }
      if (guestDraftId) {
        removeGuestDraft(guestDraftId);
        clearGuestDraftFromUrl(guestDraftId);
        setGuestDraftId(null);
      } else {
        const storedDraft = readSavedDraft(userId);
        if (!storedDraft || JSON.stringify(storedDraft.draftList) === JSON.stringify(draftList)) {
          saveDraftToSession(userId, null);
        }
      }
      currentDraftRef.current = null;
      setActiveList(list);
      setDraftList(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "저장하지 못했어요.");
    } finally {
      saveInProgressRef.current = false;
      setSaving(false);
    }
  }
  async function remove() {
    if (!activeList || !window.confirm(`‘${activeList.title}’ 티어리스트를 삭제할까요?`)) return;
    setSaving(true);
    setError("");
    try {
      await requestTierLists(userId, `/${activeList.id}`, {
        method: "DELETE",
        body: {
          revision: activeList.revision
        }
      });
      setLists(previous => previous.filter(list => list.id !== activeList.id));
      setActiveList(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "삭제하지 못했어요.");
    } finally {
      setSaving(false);
    }
  }
  async function copyShareLink() {
    if (!activeList) return;
    const shareLink = `${window.location.origin}/tier-lists/${activeList.id}`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(shareLink);
      setManualShareLink("");
      setCopied(true);
    } catch {
      setManualShareLink(shareLink);
      setError("아래 링크를 선택해서 직접 복사해 주세요.");
    }
  }
  const prepareGuestLogin = useCallback((sameTab: boolean): string | null => {
    if (!draftList) return null;
    try {
      const draftId = guestDraftId ?? newId();
      if (!saveGuestTierDraft(localStorage, draftId, draftList)) {
        setError("초안을 이 브라우저에 보관하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.");
        return null;
      }
      const returnPath = guestTierDraftReturnPath(draftId);
      if (!returnPath) throw new Error("Invalid draft id");
      window.history.replaceState(window.history.state, "", returnPath);
      isTransferringToLoginRef.current = sameTab;
      return returnPath;
    } catch {
      isTransferringToLoginRef.current = false;
      setError("초안을 이 브라우저에 보관하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.");
      return null;
    }
  }, [draftList, guestDraftId]);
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
  async function openRatingTierList() {
    if (!userId) {
      const initialDraft = createDefaultTierListContent(watchedMovies, watchedLogs);
      try {
        const draftId = newId();
        const returnPath = guestTierDraftReturnPath(draftId);
        if (!returnPath || !saveGuestTierDraft(localStorage, draftId, initialDraft)) throw new Error("Draft storage unavailable");
        window.history.replaceState(window.history.state, "", returnPath);
        setGuestDraftId(draftId);
      } catch {
        setDraftStorageUnavailable(true);
      }
      setDraftList(initialDraft);
      return;
    }
    if (isLoading || openingDefaultRef.current) return;
    openingDefaultRef.current = true;
    setOpeningDefault(true);
    setError("");
    try {
      const list = defaultList
        ? await requestTierLists<TierList>(userId, `/${defaultList.id}`)
        : await requestTierLists<TierList>(userId, "/default", {
            method: "POST",
            body: createDefaultTierListContent(watchedMovies, watchedLogs),
          });
      setLists((previous) => [list, ...previous.filter((item) => item.id !== list.id)]);
      setActiveList(list);
      setDraftList({ title: list.title, visibility: list.visibility, ranks: list.ranks, items: list.items });
      setCopied(false);
      setManualShareLink("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "기본 티어표를 불러오지 못했어요.");
    } finally {
      openingDefaultRef.current = false;
      setOpeningDefault(false);
    }
  }
  const ratedMovieCount = defaultList?.items.length ?? watchedLogs.filter((log) => log.rating !== null || log.tier).length;
  const ratingTierCard = (
    <button className={styles.card} type="button" disabled={!!userId && (isLoading || isOpeningDefault)} onClick={() => void openRatingTierList()}>
      <div className={styles.cardHeader}>
        <strong>{defaultList?.title ?? "내 별점 티어표"}</strong>
        <span>{isOpeningDefault ? "불러오는 중…" : `${ratedMovieCount}편`}</span>
      </div>
      <div className={styles.preview} aria-hidden="true">
        {(defaultList?.ranks ?? defaultTierListRanks).slice(0, 7).map((rank, index) => (
          <i key={rank.id} style={{ backgroundColor: ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea", "#ded6ef", "#e5dce0"][index] }}>{rank.name}</i>
        ))}
      </div>
    </button>
  );
  if (!userId && !draftList) return <div className={styles.root}>
    <div className={styles.heading}><div><h2>내 티어표</h2><p>주제별로 영화의 순위를 만들어 보세요.</p></div></div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.cards}>{ratingTierCard}</div>
    <p>로그인하면 나만의 티어표를 만들 수 있어요.</p>
  </div>;
  return <div className={styles.root}>
    {activeList || draftList ? <button className={styles.back} disabled={isSaving} onClick={() => {
      if (hasUnsavedChanges && !window.confirm("작성 중인 내용을 나갈까요?")) return;
      currentDraftRef.current = null;
      if (guestDraftId) {
        removeGuestDraft(guestDraftId);
        clearGuestDraftFromUrl(guestDraftId);
        setGuestDraftId(null);
      } else {
        saveDraftToSession(userId, null);
      }
      setDraftList(null);
      setActiveList(null);
      setError("");
    }}><ArrowLeft size={16} /> 내 티어표</button> : <div className={styles.heading}><div><h2>내 티어표</h2><p>주제를 정하고 영화들을 나만의 기준으로 나눠보세요.</p></div><button className={styles.primary} disabled={isLoading} onClick={() => {
        setActiveList(null);
        setDraftList(emptyList());
        setError("");
      }}><Plus size={17} /> 새 티어리스트</button></div>}
    {error && <div className={styles.error} role="alert">{error} {!draftList && !activeList && <button onClick={() => {
        setLoading(true);
        setReload(value => value + 1);
      }}>다시 시도</button>}</div>}
    {draftList ? <fieldset className={styles.editor} disabled={isSaving}>
      {isDraftStorageUnavailable && <p role="alert" className={styles.error}>임시 저장을 사용할 수 없어 화면을 벗어나면 작성 중인 내용이 사라질 수 있어요.</p>}
      <div className={styles.editorMeta}>
      <label>티어표 이름<input value={draftList.title} maxLength={60} placeholder="예: 2026 한국영화" onChange={event => setDraftList({
          ...draftList,
          title: event.target.value
        })} /></label>
      <label>공개 범위<select value={draftList.visibility} onChange={event => setDraftList({
          ...draftList,
          visibility: event.target.value as ListVisibility
        })}>{Object.entries(listVisibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      {activeList?.isDefault && <p className={styles.autoNotice}>새로 별점을 남긴 영화는 이 티어표에 자동으로 추가되며, 선택한 공개 범위에 따라 보입니다.</p>}
      {!userId && <p className={styles.autoNotice}>로그인하면 이 브라우저에서 작성한 티어표를 이어서 저장할 수 있어요.</p>}
      {!!userId && guestDraftId && <p className={styles.autoNotice} role="status">로그인 전에 작성한 티어표를 불러왔어요. {defaultList ? "기존 기본 티어표는 그대로 두고 새 티어표로 저장합니다." : "저장하면 내 별점 티어표로 사용할 수 있어요."}</p>}
      <div className={styles.sectionHeading}><div><h3>티어</h3><p>이름을 눌러 수정해 보세요</p></div><button className={styles.secondary} disabled={draftList.ranks.length >= 20} onClick={() => setDraftList({
          ...draftList,
          ranks: [...draftList.ranks, {
            id: nextRankId(draftList.ranks),
            name: `등급 ${draftList.ranks.length + 1}`
          }]
        })}><Plus size={16} /> 티어 추가</button></div>
      <TierListBoard content={draftList} editable={!isSaving} onChange={setDraftList} />
      <div className={styles.sectionHeading}><div><h3>영화 추가 <span>{draftList.items.length}편</span></h3><p>담을 등급을 고른 뒤 영화를 누르세요. 다시 누르면 빠져요.</p></div></div>
      <div className={styles.rankPicker} role="group" aria-label="영화를 담을 등급">
        <button type="button" aria-pressed={!draftList.ranks.some(rank => rank.id === selectedRankId)} onClick={() => setSelectedRankId(null)}>미분류</button>
        {draftList.ranks.map(rank => <button type="button" key={rank.id} aria-pressed={selectedRankId === rank.id} onClick={() => setSelectedRankId(rank.id)}>{rank.name || "이름 없는 등급"}</button>)}
      </div>
      <FilmListMoviePicker standalone showPopularWithoutQuery showFilters watchedMovies={watchedMovies} watchedLogs={watchedLogs} selected={draftList.items.map(item => item.movie.id)} onAdd={addMovies} onToggle={movie => draftList.items.some(item => item.movie.id === movie.id) ? setDraftList({
        ...draftList,
        items: draftList.items.filter(item => item.movie.id !== movie.id)
      }) : addMovies([movie])} />
      {userId ? <button className={styles.primary} disabled={isSaving} onClick={() => void save()}>{isSaving ? "저장 중…" : activeList ? "변경사항 저장" : guestDraftId && defaultList ? "새 티어표로 저장" : guestDraftId ? "내 별점 티어표로 저장" : "티어리스트 만들기"}</button> : <button className={styles.primary} type="button" onClick={continueToLogin}>로그인하고 이어서 만들기</button>}
    </fieldset> : activeList ? <><div className={styles.heading}><div><h2>{activeList.title}</h2><p>{listVisibilityLabels[activeList.visibility]} · {activeList.items.length}편</p></div><div className={styles.actions}><button className={styles.secondary} onClick={() => setDraftList({
            title: activeList.title,
            visibility: activeList.visibility,
            ranks: activeList.ranks,
            items: activeList.items
          })}>편집</button>{activeList.visibility !== "private" && <button className={styles.secondary} onClick={() => void copyShareLink()}>{isCopied ? "복사됨" : "링크 복사"}</button>}{!activeList.isDefault && <button className={styles.secondary} disabled={isSaving} onClick={() => void remove()}>삭제</button>}</div></div>{manualShareLink && <label className={styles.shareLink}>공유 링크<input readOnly value={manualShareLink} onFocus={event => event.currentTarget.select()} /></label>}<TierListBoard content={activeList} /></> : <><div className={styles.cards}>{ratingTierCard}{lists.filter((list) => !list.isDefault).map(list => <button className={styles.card} key={list.id} onClick={() => {
          setActiveList(list);
          setCopied(false);
          setManualShareLink("");
        }}><div className={styles.cardHeader}><strong>{list.title}</strong><span>{listVisibilityLabels[list.visibility]} · {list.items.length}편</span></div><div className={styles.preview}>{list.ranks.slice(0, 7).map((rank, index) => <i key={rank.id} style={{
              backgroundColor: ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea"][index % 5]
            }}>{rank.name}</i>)}</div></button>)}</div>{isLoading && <p role="status">티어표를 불러오는 중이에요…</p>}</>}
  </div>;
}
