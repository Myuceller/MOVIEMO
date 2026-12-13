"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Plus, ArrowLeft, ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmLog } from "@/lib/scene-store";
import { requestTierLists } from "@/lib/api/tier-lists";
import { createDefaultTierListContent } from "@/lib/default-tier-list";
import { listVisibilityLabels, type ListVisibility } from "@/types/film-list";
import { defaultTierListRanks, type TierList, type TierListContent } from "@/types/tier-list";
import { FilmListMoviePicker } from "./film-lists";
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

function nextRankId(ranks: TierListContent["ranks"]) {
  const existingIds = new Set(ranks.map(rank => rank.id));
  let number = 1;
  while (existingIds.has(`rank-${number}`)) number += 1;
  return `rank-${number}`;
}

export function TierListBoard({
  content,
  editable = false,
  onChange
}: {
  content: TierListContent;
  editable?: boolean;
  onChange?: (content: TierListContent) => void;
}) {
  const [draggedMovieId, setDraggedMovieId] = useState<string | null>(null);
  function moveMovie(movieId: string, rankId: string | null) {
    onChange?.({
      ...content,
      items: content.items.map(item => item.movie.id === movieId ? {
        ...item,
        rankId
      } : item)
    });
  }
  function moveRank(rankId: string, direction: -1 | 1) {
    const currentIndex = content.ranks.findIndex(rank => rank.id === rankId);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= content.ranks.length) return;
    const ranks = [...content.ranks];
    [ranks[currentIndex], ranks[targetIndex]] = [ranks[targetIndex], ranks[currentIndex]];
    onChange?.({
      ...content,
      ranks
    });
  }
  return <div className={styles.board}>
    {[...content.ranks, {
      id: "",
      name: "미분류"
    }].map((rank, index) => {
      const rankId = rank.id || null;
      const items = content.items.filter(item => item.rankId === rankId);
      return <section key={rank.id || "unranked"} className={styles.row} onDragOver={event => {
        if (editable) event.preventDefault();
      }} onDrop={event => {
        event.preventDefault();
        if (editable && draggedMovieId) moveMovie(draggedMovieId, rankId);
        setDraggedMovieId(null);
      }}>
        <div className={styles.rank} style={{
          backgroundColor: ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea"][index % 5]
        }}>
          {editable && rankId ? <><input aria-label={`${rank.name} 등급 이름`} value={rank.name} maxLength={30} onChange={event => onChange?.({
              ...content,
              ranks: content.ranks.map(entry => entry.id === rankId ? {
                ...entry,
                name: event.target.value
              } : entry)
            })} /><div className={styles.rankActions}><button type="button" aria-label={`${rank.name} 등급 위로`} disabled={index === 0} onClick={() => moveRank(rankId, -1)}><ArrowUp size={15} /></button><button type="button" aria-label={`${rank.name} 등급 아래로`} disabled={index === content.ranks.length - 1} onClick={() => moveRank(rankId, 1)}><ArrowDown size={15} /></button><button type="button" aria-label={`${rank.name} 등급 삭제`} disabled={content.ranks.length === 1} onClick={() => onChange?.({
                ...content,
                ranks: content.ranks.filter(entry => entry.id !== rankId),
                items: content.items.map(item => item.rankId === rankId ? {
                  ...item,
                  rankId: null
                } : item)
              })}><Trash2 size={15} /></button></div></> : <strong>{rank.name}</strong>}
        </div>
        <div className={styles.films}>{items.map(({
            movie
          }) => <div className={styles.film} key={movie.id} draggable={editable} onDragStart={() => setDraggedMovieId(movie.id)} onDragEnd={() => setDraggedMovieId(null)}>
          <Image src={movie.poster} alt="" width={100} height={150} sizes="80px" />
          <span title={movie.title}>{movie.title}</span>
          {editable && <select aria-label={`${movie.title} 등급`} value={rankId ?? ""} onChange={event => moveMovie(movie.id, event.target.value || null)}><option value="">미분류</option>{content.ranks.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>}
        </div>)}{items.length === 0 && <span className={styles.emptyRow}>{editable ? "영화를 끌어오거나 등급을 선택하세요" : ""}</span>}</div>
      </section>;
    })}
  </div>;
}
export function TopicTierLists({
  userId,
  watchedMovies,
  watchedLogs,
  existingBoard
}: {
  userId: string;
  watchedMovies: ArchiveMovie[];
  watchedLogs: FilmLog[];
  existingBoard: React.ReactNode;
}) {
  const [lists, setLists] = useState<TierList[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeList, setActiveList] = useState<TierList | null>(null);
  const [draftList, setDraftList] = useState<TierListContent | null>(null);
  const [selectedRankId, setSelectedRankId] = useState<string | null>(null);
  const [isExistingBoardVisible, setShowExisting] = useState(false);
  const [isOpeningDefault, setOpeningDefault] = useState(false);
  const openingDefaultRef = useRef(false);
  const [isSaving, setSaving] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const [reload, setReload] = useState(0);
  const [manualShareLink, setManualShareLink] = useState("");
  const [isDraftStorageUnavailable, setDraftStorageUnavailable] = useState(false);
  const currentDraftRef = useRef<SavedTierListDraft | null>(null);
  const saveInProgressRef = useRef(false);

  useEffect(() => {
    if (!draftList) return;
    currentDraftRef.current = { draftList, activeList };
    const timer = window.setTimeout(() => {
      setDraftStorageUnavailable(!saveDraftToSession(userId, currentDraftRef.current));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draftList, activeList, userId]);

  useEffect(() => {
    return () => {
      if (currentDraftRef.current) saveDraftToSession(userId, currentDraftRef.current);
    };
  }, [userId]);

  useEffect(() => {
    if (!draftList) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (currentDraftRef.current) saveDraftToSession(userId, currentDraftRef.current);
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [draftList, userId]);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    requestTierLists<TierList[]>(userId, "", undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setLists(result);
      const savedDraft = readSavedDraft(userId);
      if (savedDraft) {
        currentDraftRef.current = savedDraft;
        setDraftList(savedDraft.draftList);
        setActiveList(savedDraft.activeList);
      }
      setLoading(false);
      setError("");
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
      const list = await requestTierLists<TierList>(userId, activeList ? `/${activeList.id}` : "", {
        method: activeList ? "PUT" : "POST",
        body: activeList ? {
          content: draftList,
          revision: activeList.revision
        } : draftList
      });
      setLists(previous => [list, ...previous.filter(item => item.id !== list.id)]);
      const storedDraft = readSavedDraft(userId);
      if (!storedDraft || JSON.stringify(storedDraft.draftList) === JSON.stringify(draftList)) {
        saveDraftToSession(userId, null);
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
  const defaultList = lists.find((list) => list.isDefault);
  async function openRatingTierList() {
    if (!userId) {
      setShowExisting(true);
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
      <strong>{defaultList?.title ?? "내 별점 티어표"}</strong>
      <span>{isOpeningDefault ? "불러오는 중…" : `기본 티어표 · ${ratedMovieCount}편`}</span>
      <div className={styles.preview} aria-hidden="true">
        {(defaultList?.ranks ?? defaultTierListRanks).slice(0, 7).map((rank, index) => (
          <i key={rank.id} style={{ backgroundColor: ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea", "#ded6ef", "#e5dce0"][index] }}>{rank.name}</i>
        ))}
      </div>
    </button>
  );
  if (isExistingBoardVisible) return <div className={styles.root}><button className={styles.back} onClick={() => setShowExisting(false)}><ArrowLeft size={16} /> 내 티어표</button>{existingBoard}</div>;
  if (!userId) return <div className={styles.root}>
    <div className={styles.heading}><div><h2>내 티어표</h2><p>주제별로 영화의 순위를 만들어 보세요.</p></div></div>
    <div className={styles.cards}>{ratingTierCard}</div>
    <p>로그인하면 나만의 티어표를 만들 수 있어요.</p>
  </div>;
  return <div className={styles.root}>
    {activeList || draftList ? <button className={styles.back} disabled={isSaving} onClick={() => {
      if (draftList && !window.confirm("작성 중인 내용을 나갈까요?")) return;
      currentDraftRef.current = null;
      saveDraftToSession(userId, null);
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
      <label>티어리스트 이름<input value={draftList.title} maxLength={60} placeholder="예: 2026 한국영화" onChange={event => setDraftList({
          ...draftList,
          title: event.target.value
        })} /></label>
      <label>공개 범위<select value={draftList.visibility} onChange={event => setDraftList({
          ...draftList,
          visibility: event.target.value as ListVisibility
        })}>{Object.entries(listVisibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {activeList?.isDefault && <p className={styles.autoNotice}>새로 별점을 남긴 영화는 이 티어표에 자동으로 추가되며, 선택한 공개 범위에 따라 보입니다.</p>}
      <div className={styles.sectionHeading}><div><h3>영화 추가 <span>{draftList.items.length}편</span></h3><p>담을 등급을 고른 뒤 영화를 누르세요. 다시 누르면 빠져요.</p></div></div>
      <div className={styles.rankPicker} role="group" aria-label="영화를 담을 등급">
        <button type="button" aria-pressed={!draftList.ranks.some(rank => rank.id === selectedRankId)} onClick={() => setSelectedRankId(null)}>미분류</button>
        {draftList.ranks.map(rank => <button type="button" key={rank.id} aria-pressed={selectedRankId === rank.id} onClick={() => setSelectedRankId(rank.id)}>{rank.name || "이름 없는 등급"}</button>)}
      </div>
      <FilmListMoviePicker standalone showPopularWithoutQuery watchedMovies={watchedMovies} watchedLogs={watchedLogs} selected={draftList.items.map(item => item.movie.id)} onAdd={addMovies} onToggle={movie => draftList.items.some(item => item.movie.id === movie.id) ? setDraftList({
        ...draftList,
        items: draftList.items.filter(item => item.movie.id !== movie.id)
      }) : addMovies([movie])} />
      <div className={styles.sectionHeading}><div><h3>등급과 영화</h3><p>등급 이름과 순서를 바꾸거나 영화를 다른 줄로 옮겨보세요.</p></div><button className={styles.secondary} disabled={draftList.ranks.length >= 20} onClick={() => setDraftList({
          ...draftList,
          ranks: [...draftList.ranks, {
            id: nextRankId(draftList.ranks),
            name: `등급 ${draftList.ranks.length + 1}`
          }]
        })}><Plus size={16} /> 등급 추가</button></div>
      <TierListBoard content={draftList} editable={!isSaving} onChange={setDraftList} />
      <button className={styles.primary} disabled={isSaving} onClick={() => void save()}>{isSaving ? "저장 중…" : activeList ? "변경사항 저장" : "티어리스트 만들기"}</button>
    </fieldset> : activeList ? <><div className={styles.heading}><div><h2>{activeList.title}</h2><p>{listVisibilityLabels[activeList.visibility]} · {activeList.items.length}편</p></div><div className={styles.actions}><button className={styles.secondary} onClick={() => setDraftList({
            title: activeList.title,
            visibility: activeList.visibility,
            ranks: activeList.ranks,
            items: activeList.items
          })}>편집</button>{activeList.visibility !== "private" && <button className={styles.secondary} onClick={() => void copyShareLink()}>{isCopied ? "복사됨" : "링크 복사"}</button>}{!activeList.isDefault && <button className={styles.secondary} disabled={isSaving} onClick={() => void remove()}>삭제</button>}</div></div>{manualShareLink && <label className={styles.shareLink}>공유 링크<input readOnly value={manualShareLink} onFocus={event => event.currentTarget.select()} /></label>}<TierListBoard content={activeList} /></> : <><div className={styles.cards}>{ratingTierCard}{lists.filter((list) => !list.isDefault).map(list => <button className={styles.card} key={list.id} onClick={() => {
          setActiveList(list);
          setCopied(false);
          setManualShareLink("");
        }}><strong>{list.title}</strong><span>{listVisibilityLabels[list.visibility]} · {list.items.length}편</span><div className={styles.preview}>{list.ranks.slice(0, 7).map((rank, index) => <i key={rank.id} style={{
              backgroundColor: ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea"][index % 5]
            }}>{rank.name}</i>)}</div></button>)}</div>{isLoading && <p role="status">티어표를 불러오는 중이에요…</p>}</>}
  </div>;
}
