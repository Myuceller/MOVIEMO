"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Plus, ArrowLeft, ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmLog } from "@/lib/scene-store";
import { requestTierLists } from "@/lib/api/tier-lists";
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
  const [isExistingBoardVisible, setShowExisting] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [isCopied, setCopied] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    requestTierLists<TierList[]>(userId, "", undefined, controller.signal).then(result => {
      setLists(result);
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
    setDraftList({
      ...draftList,
      items: [...draftList.items, ...movies.filter(movie => !existingIds.has(movie.id)).map(movie => ({
        movie,
        rankId: null
      }))]
    });
  }
  async function save() {
    if (!draftList || !draftList.title.trim() || draftList.ranks.some(rank => !rank.name.trim())) {
      setError("제목과 등급 이름을 입력해 주세요.");
      return;
    }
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
      setActiveList(list);
      setDraftList(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "저장하지 못했어요.");
    } finally {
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
  if (isExistingBoardVisible) return <div className={styles.root}><button className={styles.back} onClick={() => setShowExisting(false)}><ArrowLeft size={16} /> 티어리스트</button>{existingBoard}</div>;
  if (!userId) return <div className={styles.root}><p>로그인하면 주제별 티어리스트를 만들 수 있어요.</p>{existingBoard}</div>;
  return <div className={styles.root}>
    {activeList || draftList ? <button className={styles.back} onClick={() => {
      if (draftList && !window.confirm("작성 중인 내용을 나갈까요?")) return;
      setDraftList(null);
      setActiveList(null);
      setError("");
    }}><ArrowLeft size={16} /> 내 티어리스트</button> : <div className={styles.heading}><div><h2>내 티어리스트</h2><p>주제를 정하고 영화들을 나만의 기준으로 나눠보세요.</p></div><button className={styles.primary} onClick={() => {
        setActiveList(null);
        setDraftList(emptyList());
        setError("");
      }}><Plus size={17} /> 새 티어리스트</button></div>}
    {error && <div className={styles.error} role="alert">{error} {!draftList && !activeList && <button onClick={() => {
        setLoading(true);
        setReload(value => value + 1);
      }}>다시 시도</button>}</div>}
    {draftList ? <div className={styles.editor}>
      <label>티어리스트 이름<input value={draftList.title} maxLength={60} placeholder="예: 2026 한국영화" onChange={event => setDraftList({
          ...draftList,
          title: event.target.value
        })} /></label>
      <label>공개 범위<select value={draftList.visibility} onChange={event => setDraftList({
          ...draftList,
          visibility: event.target.value as ListVisibility
        })}>{Object.entries(listVisibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <div className={styles.sectionHeading}><div><h3>등급과 영화</h3><p>등급 이름을 바꾸고, 영화를 선택해 원하는 줄에 배치하세요.</p></div><button className={styles.secondary} disabled={draftList.ranks.length >= 20} onClick={() => setDraftList({
          ...draftList,
          ranks: [...draftList.ranks, {
            id: crypto.randomUUID(),
            name: `등급 ${draftList.ranks.length + 1}`
          }]
        })}><Plus size={16} /> 등급 추가</button></div>
      <TierListBoard content={draftList} editable onChange={setDraftList} />
      <div className={styles.sectionHeading}><div><h3>영화 추가 <span>{draftList.items.length}편</span></h3><p>영화를 누르면 바로 담겨요. 다시 누르면 빠져요.</p></div></div>
      <FilmListMoviePicker watchedMovies={watchedMovies} watchedLogs={watchedLogs} selected={draftList.items.map(item => item.movie.id)} onAdd={addMovies} onToggle={movie => draftList.items.some(item => item.movie.id === movie.id) ? setDraftList({
        ...draftList,
        items: draftList.items.filter(item => item.movie.id !== movie.id)
      }) : addMovies([movie])} />
      <button className={styles.primary} disabled={isSaving} onClick={() => void save()}>{isSaving ? "저장 중…" : activeList ? "변경사항 저장" : "티어리스트 만들기"}</button>
    </div> : activeList ? <><div className={styles.heading}><div><h2>{activeList.title}</h2><p>{listVisibilityLabels[activeList.visibility]} · {activeList.items.length}편</p></div><div className={styles.actions}><button className={styles.secondary} onClick={() => setDraftList({
            title: activeList.title,
            visibility: activeList.visibility,
            ranks: activeList.ranks,
            items: activeList.items
          })}>편집</button>{activeList.visibility !== "private" && <button className={styles.secondary} onClick={() => {
            void navigator.clipboard.writeText(`${window.location.origin}/tier-lists/${activeList.id}`).then(() => setCopied(true)).catch(() => setError("링크를 복사하지 못했어요."));
          }}>{isCopied ? "복사됨" : "링크 복사"}</button>}<button className={styles.secondary} disabled={isSaving} onClick={() => void remove()}>삭제</button></div></div><TierListBoard content={activeList} /></> : <><button className={styles.existing} onClick={() => setShowExisting(true)}>내 영화 티어 보기 →</button>{isLoading ? <p role="status">티어리스트를 불러오는 중이에요…</p> : !error && lists.length === 0 ? <div className={styles.empty}><p>아직 만든 티어리스트가 없어요.</p><button className={styles.primary} onClick={() => setDraftList(emptyList())}><Plus size={17} /> 새 티어리스트 만들기</button></div> : <div className={styles.cards}>{lists.map(list => <button className={styles.card} key={list.id} onClick={() => {
          setActiveList(list);
          setCopied(false);
        }}><strong>{list.title}</strong><span>{listVisibilityLabels[list.visibility]} · {list.items.length}편</span><div className={styles.preview}>{list.ranks.slice(0, 5).map((rank, index) => <i key={rank.id} style={{
              backgroundColor: ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea"][index % 5]
            }}>{rank.name}</i>)}</div></button>)}</div>}</>}
  </div>;
}
