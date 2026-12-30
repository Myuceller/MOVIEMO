"use client";

import { SlidingGroup } from "@/components/ui/sliding-group";
import { useLoginAction } from "@/hooks/use-login-action";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { BackIcon } from "@/components/ui/back-icon";
import { trackFeature } from "@/lib/analytics/events";
import { getShareOrigin } from "@/lib/site-url";
import {
  memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from "react";
import {
  Plus,
  ArrowUp,
  ArrowDown,
  X,
  Link as LinkIcon,
  ListVideo,
  Check,
  Search,
} from "lucide-react";
import { Modal } from "./ui";
import { WindowedList } from "./windowed-list";
import { ListCover, ListFilms, ListFilmsSkeleton } from "./film-list-gallery";
import { ListExposure } from "./list-exposure";
import { FilmListCardsSkeleton, FilmListsHeading } from "./list-loading";
import { TierCatalogResults, TierWatchedResults } from "./tier-candidate-results";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { useMovieSearch } from "@/hooks/use-movie-search";
import { normalizeMovie, type ArchiveMovie } from "@/lib/archive-movies";
import {
  clearNewFilmListDraft,
  hasFilmListDraftChanges,
  readNewFilmListDraft,
  saveNewFilmListDraft,
} from "@/lib/film-list-draft";
import { FilmListRequestError, fetchFilmListDetail, fetchFilmListSummaries, requestLists } from "@/lib/api/film-lists";
import {
  FILM_LIST_COVER_SIZE,
  listVisibilityLabels,
  type FilmListSummary,
  type FilmList,
  type FilmListContent,
  type FilmListItem,
  type ListVisibility,
} from "@/types/film-list";
import styles from "./film-lists.module.css";
import type { FilmLog } from "@/lib/scene-model";
import { sortWatchedMovies, type WatchedSort } from "@/lib/list-movie-picker";
import { filterTierMovieCandidates, getTierMovieFilterOptions } from "@/lib/tier-movie-filters";
import { TMDB_MOVIE_GENRES } from "@/lib/tmdb-genres";

type ListNotice = { kind: "copied" | "copy-failed" | "deleted" | "saved"; message: string };
type ListEditorState =
  | { kind: "new"; restoredDraft?: FilmListContent }
  | { kind: "edit"; list: FilmList };

const listItemKey = (item: FilmListItem) => item.movie.id;
const movieKey = (movie: ArchiveMovie) => movie.id;
const earliestCatalogYear = 1888;
const latestCatalogYear = new Date().getFullYear() + 2;
const catalogYearOptions = Array.from(
  { length: latestCatalogYear - earliestCatalogYear + 1 },
  (_, index) => String(latestCatalogYear - index),
);
const catalogGenreOptions = TMDB_MOVIE_GENRES.map((genre) => ({
  label: genre.name,
  value: String(genre.id),
}));

function summarizeFilmList(list: FilmList): FilmListSummary {
  return {
    id: list.id, title: list.title, description: list.description, visibility: list.visibility,
    revision: list.revision, itemCount: list.items.length,
    posters: list.items.slice(0, FILM_LIST_COVER_SIZE).map(({ movie }) => ({
      id: movie.id, title: movie.title, poster: movie.poster,
    })),
  };
}

export function FilmLists({
  userId,
  watchedMovies,
  watchedLogs,
  onOpen,
}: {
  userId: string;
  watchedMovies: ArchiveMovie[];
  watchedLogs: FilmLog[];
  onOpen: (movie: ArchiveMovie) => void;
}) {
  const { t } = useI18n();
  const [filmLists, setFilmLists] = useState<FilmListSummary[] | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [detailError, setDetailError] = useState("");
  const overviewRequest = useRef<AbortController | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [selectedList, setSelectedList] = useState<FilmList | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  useEffect(() => () => detailRequest.current?.abort(), []);
  const [listEditorState, setListEditorState] = useState<ListEditorState | null>(() => {
    const restoredDraft = readNewFilmListDraft(userId);
    return restoredDraft ? { kind: "new", restoredDraft } : null;
  });
  const [notice, setNotice] = useState<ListNotice | null>(null);
  const [isDeleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [isDeletingList, setDeletingList] = useState(false);
  const requestKey = `${userId}:${refresh}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const isRefreshingLists = settledKey !== requestKey;
  useEffect(() => {
    const controller = new AbortController();
    overviewRequest.current = controller;
    fetchFilmListSummaries(userId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setFilmLists(data);
          setOverviewError("");
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setOverviewError(error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          overviewRequest.current = null;
          setSettledKey(requestKey);
        }
      });
    return () => controller.abort();
  }, [userId, requestKey]);
  function cancelOverviewRequest() {
    if (!overviewRequest.current) return;
    overviewRequest.current.abort();
    overviewRequest.current = null;
    setSettledKey(requestKey);
  }
  function refreshOverview() {
    setRefresh(value => value + 1);
  }
  useLoginAction(userId, "new-list", () => {
    if (!listEditorState) startNewList();
  });

  function startNewList() {
    setListEditorState({ kind: "new" });
    setNotice(null);
  }
  function editSelectedList() {
    if (selectedList) {
      setListEditorState({ kind: "edit", list: selectedList });
    }
  }
  async function openList(id: string) {
    cancelOverviewRequest();
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelectedListId(id);
    setSelectedList(null);
    setNotice(null);
    setDetailError("");
    setDeleteConfirmationOpen(false);
    try {
      const list = await fetchFilmListDetail(userId, id, controller.signal);
      if (controller.signal.aborted) return;
      setSelectedList(list);
      setFilmLists(previous => previous?.map(summary =>
        summary.id === id && summary.revision !== list.revision ? summarizeFilmList(list) : summary,
      ) ?? null);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof FilmListRequestError && error.status === 404) {
        setFilmLists(previous => previous?.filter(summary => summary.id !== id) ?? null);
      }
      setDetailError(error instanceof Error ? error.message : t("리스트를 열지 못했어요."));
    }
  }
  async function copyListLink() {
    if (!selectedList) {
      return;
    }
    try {
      await navigator.clipboard.writeText(`${getShareOrigin(location.origin)}/lists/${selectedList.id}`);
      trackFeature("film_list_link_copied");
      setNotice({ kind: "copied", message: t("리스트 링크를 복사했어요.") });
    } catch {
      setNotice({
        kind: "copy-failed",
        message: t("링크를 복사하지 못했어요. 아래 주소를 직접 복사해 주세요."),
      });
    }
  }
  async function deleteSelectedList() {
    if (!selectedList) {
      return;
    }
    setDeletingList(true);
    try {
      await requestLists(userId, `/${selectedList.id}`, {
        method: "DELETE",
        body: { revision: selectedList.revision },
      });
      trackFeature("film_list_deleted");
      if (overviewRequest.current) {
        cancelOverviewRequest();
        refreshOverview();
      }
      setFilmLists((prev) => prev?.filter((filmList) => filmList.id !== selectedList.id) ?? []);
      setSelectedListId(null);
      setSelectedList(null);
      setDeleteConfirmationOpen(false);
      setNotice({ kind: "deleted", message: t("리스트를 삭제했어요. 관람 기록은 유지됩니다.") });
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : t("삭제하지 못했어요."));
    } finally {
      setDeletingList(false);
    }
  }
  function returnToListOverview() {
    detailRequest.current?.abort();
    setSelectedListId(null);
    setSelectedList(null);
    setNotice(null);
    setDetailError("");
    setDeleteConfirmationOpen(false);
  }
  const visibleError = selectedListId ? detailError : overviewError;
  const selectedSummary = selectedListId ? filmLists?.find(list => list.id === selectedListId) : undefined;
  const selectedHeader = selectedList ?? selectedSummary;
  return (
    <div className={styles.root}>
      {visibleError && (
        <div role="alert" className={styles.error}>
          {visibleError} <button onClick={() => selectedListId ? void openList(selectedListId) : refreshOverview()}>{t("다시 불러오기")}</button>
        </div>
      )}
      {!selectedListId && filmLists && isRefreshingLists && (
        <span role="status" className="sr-only">{t("리스트를 새로 불러오는 중…")}</span>
      )}
      {selectedListId && (
        <button className={styles.back} disabled={isDeletingList} onClick={returnToListOverview}><BackIcon /> {t("내 리스트")}</button>
      )}
      {selectedHeader && (
        <>
          <div className={styles.heading}>
            <h2>{selectedHeader.title}</h2>
            <span className={styles.badge}>{t(listVisibilityLabels[selectedHeader.visibility])}</span>
          </div>
          {selectedHeader.description && <p className={styles.description}>{selectedHeader.description}</p>}
        </>
      )}
      {selectedHeader && (selectedList || !detailError) && (
        <>
          <p className={styles.muted}>
            {t("{count}편", { count: selectedList ? selectedList.items.length : selectedSummary?.itemCount ?? 0 })} ·{" "}
            {selectedList?.ownerName ?? <span className={`${styles.skeleton} ${styles.pendingOwner}`} aria-hidden="true" />}
          </p>
          <div className={styles.toolbar}>
            <button className={styles.primary} disabled={!selectedList} onClick={editSelectedList}>
              <Plus size={16} /> {t("영화 추가 · 편집")}
            </button>
            {selectedHeader.visibility !== "private" && (
              <button disabled={!selectedList} onClick={copyListLink}>
                <LinkIcon size={16} /> {t("링크 복사")}
              </button>
            )}
            <button disabled={!selectedList} onClick={() => setDeleteConfirmationOpen(true)}>{t("리스트 삭제")}</button>
          </div>
          {selectedList?.visibility === "public" && selectedList.items.length > 0 && (
            <ListExposure key={selectedList.id + ":" + selectedList.revision} list={selectedList} />
          )}
          {selectedList && notice?.kind === "copy-failed" && (
            <input
              readOnly
              aria-label={t("공유 주소")}
              value={`${getShareOrigin(location.origin)}/lists/${selectedList.id}`}
            />
          )}
          {selectedHeader.visibility === "private" && (
            <p className={styles.muted}>
              {t("공유하려면 편집에서 친구만 보기 또는 전체 공개로 바꿔주세요.")}
            </p>
          )}
        </>
      )}
      {selectedList ? (
        <>
          {isDeleteConfirmationOpen && (
            <div className={styles.confirm}>
              <p>
                {t("〈{title}〉 리스트를 삭제할까요? 리스트의 영화와 추천 이유가 삭제됩니다.", { title: selectedList.title })}
              </p>
              <div className={styles.toolbar}>
                <button disabled={isDeletingList} onClick={deleteSelectedList}>
                  {isDeletingList
                    ? <LoadingIndicator size="small" label={t("삭제 중…")} />
                    : t("삭제하기")}
                </button>
                <button disabled={isDeletingList} onClick={() => setDeleteConfirmationOpen(false)}>
                  {t("취소")}
                </button>
              </div>
            </div>
          )}
          <ListFilms list={selectedList} onOpen={onOpen} />
          {!selectedList.items.length && (
            <div className={styles.empty}>
              <h3>{t("첫 영화를 담아보세요.")}</h3>
              <p>{t("본 영화도, 앞으로 보고 싶은 영화도 좋아요.")}</p>
              <button onClick={editSelectedList}>{t("영화 추가")}</button>
            </div>
          )}
        </>
      ) : selectedListId ? (
        !detailError && <ListFilmsSkeleton itemCount={selectedSummary?.itemCount} />
      ) : (
        <>
          <FilmListsHeading onCreate={startNewList} />
          {!filmLists && isRefreshingLists && <FilmListCardsSkeleton />}
          {filmLists?.length === 0 && (
            <div className={styles.empty}>
              <ListVideo size={32} />
              <h3>{t("어떤 영화들을 모아볼까요?")}</h3>
              <p>{t("감성 충만, 비 오는 날, 친구에게 추천하고 싶은 영화…")}</p>
              <button onClick={startNewList}>{t("첫 리스트 만들기")}</button>
            </div>
          )}
          <div className={styles.grid}>
            {filmLists?.map((filmList) => (
              <article className={styles.card} key={filmList.id}>
                <div className={styles.heading}>
                  <h3>
                    <button
                      className={styles.listTitle}
                      onClick={() => void openList(filmList.id)}
                    >
                      {filmList.title}
                    </button>
                  </h3>
                  <span className={styles.badge}>{t(listVisibilityLabels[filmList.visibility])}</span>
                </div>
                {filmList.description && <p className={styles.preview}>{filmList.description}</p>}
                <ListCover key={filmList.revision} list={filmList} userId={userId} onRefresh={refreshOverview} />
                <div className={styles.cardFooter}>
                  <span>{t("{count}편", { count: filmList.itemCount })}</span>
                  <button
                    className={styles.textAction}
                    aria-label={t("{title} 리스트 전체 보기", { title: filmList.title })}
                    onClick={() => void openList(filmList.id)}
                  >
                    {t("리스트 보기 →")}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {notice && <p role="status">{notice.message}</p>}
      {listEditorState && (
        <FilmListEditor
          key={listEditorState.kind === "new" ? "new" : listEditorState.list.id}
          userId={userId}
          editor={listEditorState}
          watchedMovies={watchedMovies}
          watchedLogs={watchedLogs}
          onClose={() => setListEditorState(null)}
          onSaved={(saved) => {
            cancelOverviewRequest();
            if (!filmLists || isRefreshingLists) refreshOverview();
            setOverviewError("");
            setFilmLists(previous => [summarizeFilmList(saved), ...(previous ?? []).filter(list => list.id !== saved.id)]);
            setSelectedList(saved);
            setSelectedListId(saved.id);
            setListEditorState(null);
            setDetailError("");
            setNotice({ kind: "saved", message: t("리스트를 저장했어요.") });
          }}
        />
      )}
    </div>
  );
}
function FilmListEditor({
  userId,
  editor,
  watchedMovies,
  watchedLogs,
  onClose,
  onSaved,
}: {
  userId: string;
  editor: ListEditorState;
  watchedMovies: ArchiveMovie[];
  watchedLogs: FilmLog[];
  onClose: () => void;
  onSaved: (l: FilmList) => void;
}) {
  const { t } = useI18n();
  const list = editor.kind === "edit" ? editor.list : undefined;
  const restoredDraft = editor.kind === "new" ? editor.restoredDraft : undefined;
  const initial: FilmListContent = {
    title: list?.title ?? "",
    description: list?.description ?? "",
    visibility: list?.visibility ?? "private",
    items: list?.items ?? [],
  };
  const [draft, setDraft] = useState(restoredDraft ?? initial);
  const [isSavingList, setSavingList] = useState(false);
  const [isDiscarding, setDiscarding] = useState(false);
  const [isDraftStorageUnavailable, setDraftStorageUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [isItemEditorOpen, setItemEditorOpen] = useState(false);
  const isChangingToPrivate = initial.visibility !== "private" && draft.visibility === "private";
  const hasUnsavedChanges = !isDiscarding && hasFilmListDraftChanges(initial, draft);

  useLayoutEffect(() => {
    if (!hasUnsavedChanges) {
      if (!list) clearNewFilmListDraft(userId);
      return;
    }

    function saveDraftToSession() {
      if (!list) {
        setDraftStorageUnavailable(!saveNewFilmListDraft(userId, draft));
      }
    }
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      saveDraftToSession();
      event.preventDefault();
      event.returnValue = true;
    }

    // 영화가 많은 리스트는 입력이 잠시 멈출 때 저장하고, 이탈 시에는 즉시 반영한다.
    const timer = list ? undefined : window.setTimeout(saveDraftToSession, 400);
    window.addEventListener("beforeunload", warnBeforeLeaving);
    window.addEventListener("pagehide", saveDraftToSession);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      window.removeEventListener("pagehide", saveDraftToSession);
    };
  }, [draft, hasUnsavedChanges, list, userId]);

  function confirmCloseEditor() {
    if (isSavingList) return false;
    if (!hasUnsavedChanges) return true;
    if (!window.confirm(t("저장하지 않은 변경 내용을 버릴까요?"))) return false;
    // 닫기 애니메이션 도중 새로고침해도 버린 초안을 되살리지 않는다.
    setDiscarding(true);
    return true;
  }
  async function saveFilmList() {
    if (isChangingToPrivate && !window.confirm(
      t("‘나만 보기’로 저장하면 이 리스트를 공유한 모든 그룹에서 공유가 취소돼요. 저장할까요?"),
    )) {
      return;
    }
    setSavingList(true);
    setError("");
    try {
      const saved = await requestLists<FilmList>(userId, list ? `/${list.id}` : "", {
        method: list ? "PUT" : "POST",
        body: list ? { content: draft, revision: list.revision } : draft,
      });
      trackFeature(list ? "film_list_updated" : "film_list_created");
      if (!list) clearNewFilmListDraft(userId);
      onSaved(saved);
    } catch (error) {
      setError(error instanceof Error ? error.message : t("저장하지 못했어요."));
    } finally {
      setSavingList(false);
    }
  }
  const moveListItem = useCallback((i: number, delta: number) => {
    setDraft((previousDraft) => {
      if (i + delta < 0 || i + delta >= previousDraft.items.length) {
        return previousDraft;
      }
      const items = [...previousDraft.items];
      [items[i], items[i + delta]] = [items[i + delta], items[i]];
      return { ...previousDraft, items };
    });
  }, []);
  const removeItem = useCallback(
    (id: string) =>
      setDraft((previousDraft) => ({
        ...previousDraft,
        items: previousDraft.items.filter((item) => item.movie.id !== id),
      })),
    [],
  );
  const updateNote = useCallback(
    (id: string, note: string) =>
      setDraft((previousDraft) => ({
        ...previousDraft,
        items: previousDraft.items.map((item) => (item.movie.id === id ? { ...item, note } : item)),
      })),
    [],
  );
  const selectedMovieIds = useMemo(() => draft.items.map((item) => item.movie.id), [draft.items]);
  const addMovies = useCallback(
    (movies: ArchiveMovie[]) =>
      setDraft((previousDraft) => {
        const ids = new Set(previousDraft.items.map((item) => item.movie.id));
        const added: FilmListItem[] = [];
        for (const movie of movies) {
          if (!ids.has(movie.id)) {
            ids.add(movie.id);
            added.push({ movie, note: "" });
          }
        }
        return { ...previousDraft, items: [...previousDraft.items, ...added] };
      }),
    [],
  );
  const toggleMovie = useCallback(
    (movie: ArchiveMovie) =>
      setDraft((previousDraft) => ({
        ...previousDraft,
        items: previousDraft.items.some((item) => item.movie.id === movie.id)
          ? previousDraft.items.filter((item) => item.movie.id !== movie.id)
          : [...previousDraft.items, { movie, note: "" }],
      })),
    [],
  );
  const renderEditorRow = useCallback(
    (item: FilmListItem, index: number) => (
      <EditorFilmRow
        item={item}
        index={index}
        last={index === draft.items.length - 1}
        onMove={moveListItem}
        onNote={updateNote}
        onRemove={removeItem}
      />
    ),
    [draft.items.length, moveListItem, updateNote, removeItem],
  );
  return (
    <Modal
      title={list ? t("리스트 편집") : t("새 리스트")}
      onClose={onClose}
      beforeClose={confirmCloseEditor}
      wide
    >
      <form
        className={`${styles.root} ${styles.editor}`}
        onSubmit={(event) => {
          event.preventDefault();
          void saveFilmList();
        }}
      >
        <div className={styles.editorBody}>
          <fieldset disabled={isSavingList || isDiscarding} className={styles.fields}>
            {restoredDraft && <p role="status">{t("이 탭에서 작성하던 새 리스트를 불러왔어요.")}</p>}
            {hasUnsavedChanges && isDraftStorageUnavailable && (
              <p role="alert" className={styles.error}>
                {t("이 탭에 초안을 보관할 수 없어요. 새로고침하기 전에 리스트를 저장해 주세요.")}
              </p>
            )}
            <p className={styles.muted}>{t("영화는 지금 담아도, 리스트를 만든 뒤 추가해도 좋아요.")}</p>
            <label>
              {t("리스트 이름")}<input
                required
                maxLength={60}
                value={draft.title}
                onChange={(event) =>
                  setDraft((previousDraft) => ({ ...previousDraft, title: event.target.value }))
                }
                placeholder={t("예: 감성 충만")}
              />
            </label>
            <label>
              {t("소개")} <span className={styles.muted}>{t("선택")}</span>
              <textarea
                rows={2}
                maxLength={500}
                value={draft.description}
                onChange={(event) =>
                  setDraft((previousDraft) => ({
                    ...previousDraft,
                    description: event.target.value,
                  }))
                }
                placeholder={t("어떤 영화들을 담은 리스트인가요?")}
              />
            </label>
            <div className={styles.visibilityField}>
              <span className={styles.fieldLabel}>{t("공개 범위")}</span>
              <SlidingGroup className={styles.visibilityOptions} label={t("공개 범위")} value={draft.visibility}>
                {Object.entries(listVisibilityLabels).map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={draft.visibility === value}
                    onClick={() =>
                      setDraft((previousDraft) => ({
                        ...previousDraft,
                        visibility: value as ListVisibility,
                      }))
                    }
                  >
                    {t(label)}
                  </button>
                ))}
              </SlidingGroup>
              {isChangingToPrivate && (
                <p className={styles.muted} role="status">
                  {t("저장하면 모든 그룹에서 공유가 취소돼요. 다시 공개해도 그룹에는 직접 올려야 해요.")}
                </p>
              )}
              {initial.visibility === "public" && (draft.visibility !== "public" || !draft.items.length) && (
                <p className={styles.muted}>{t("발견에 소개 중인 리스트는 저장하면 소개가 종료되고 다른 회원의 저장 목록에서도 사라져요.")}</p>
              )}
              {draft.visibility === "friends" && (
                <p className={styles.muted}>
                  {t("리스트를 올린 그룹에서는 친구가 아닌 멤버도 영화별 메모까지 볼 수 있어요.")}
                </p>
              )}
            </div>
            <div className={styles.addSection}>
              <h3 className={styles.addHeading}>
                {t("영화 추가")} <small>{t("선택")}</small>
              </h3>
              <FilmListMoviePicker
                watchedMovies={watchedMovies}
                watchedLogs={watchedLogs}
                selected={selectedMovieIds}
                onAdd={addMovies}
                onToggle={toggleMovie}
              />
            </div>
            <div className={styles.itemsSummary}>
              <h3>{t("담은 영화 · {count}편", { count: draft.items.length })}</h3>
              {draft.items.length > 0 && (
                <button
                  type="button"
                  className={styles.textAction}
                  aria-expanded={isItemEditorOpen}
                  onClick={() => setItemEditorOpen((value) => !value)}
                >
                  {isItemEditorOpen ? t("접기") : t("편집")}
                </button>
              )}
            </div>
            {isItemEditorOpen && draft.items.length > 0 && (
              <div className={styles.itemsEditor}>
                <WindowedList
                  items={draft.items}
                  itemKey={listItemKey}
                  estimate={200}
                  renderItem={renderEditorRow}
                  label={t("담은 영화 편집")}
                />
              </div>
            )}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
          </fieldset>
        </div>
        <button
          className={`${styles.primary} ${styles.save}`}
          disabled={!draft.title.trim() || isSavingList || isDiscarding}
          type="submit"
        >
          {isSavingList
            ? <LoadingIndicator size="small" label={t("저장 중…")} />
            : list ? t("변경 저장") : t("리스트 만들기")}
        </button>
      </form>
    </Modal>
  );
}
const EditorFilmRow = memo(function EditorFilmRow({
  item,
  index,
  last,
  onMove,
  onNote,
  onRemove,
}: {
  item: FilmListItem;
  index: number;
  last: boolean;
  onMove: (i: number, delta: number) => void;
  onNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.movie}>
      <Image src={item.movie.poster} width={48} height={72} alt="" />
      <div className={styles.body}>
        <strong>
          {index + 1}. {item.movie.title}
        </strong>
        <label className={styles.noteLabel}>
          {t("추천 이유")}<input
            maxLength={200}
            value={item.note}
            onChange={(event) => onNote(item.movie.id, event.target.value)}
            placeholder={t("이 영화를 담은 이유 · 선택")}
          />
        </label>
        <div className={styles.toolbar}>
          <button
            type="button"
            disabled={index === 0}
            aria-label={t("{title} 위로", { title: item.movie.title })}
            onClick={() => onMove(index, -1)}
          >
            <ArrowUp size={16} />
          </button>
          <button
            type="button"
            disabled={last}
            aria-label={t("{title} 아래로", { title: item.movie.title })}
            onClick={() => onMove(index, 1)}
          >
            <ArrowDown size={16} />
          </button>
          <button
            type="button"
            aria-label={t("{title} 목록에서 제거", { title: item.movie.title })}
            onClick={() => onRemove(item.movie.id)}
          >
            <X size={16} /> {t("제거")}
          </button>
        </div>
      </div>
    </div>
  );
});
const PickerMovieRow = memo(function PickerMovieRow({
  movie,
  added,
  joinAbove,
  joinBelow,
  caption,
  onToggle,
}: {
  movie: ArchiveMovie;
  added: boolean;
  joinAbove: boolean;
  joinBelow: boolean;
  caption: string;
  onToggle: (movie: ArchiveMovie) => void;
}) {
  const { t } = useI18n();
  return (
    <button
      className={styles.result}
      type="button"
      aria-pressed={added}
      data-join-above={joinAbove || undefined}
      data-join-below={joinBelow || undefined}
      aria-label={`${movie.title}, ${added ? t("담김, 다시 누르면 취소") : t("누르면 담기")}`}
      onClick={() => onToggle(movie)}
    >
      <Image src={movie.poster} width={36} height={54} loading="eager" alt="" />
      <span className={styles.resultText}>
        <strong>{movie.title}</strong>
        <small>{caption}</small>
      </span>
      <span className={styles.checkMark} aria-hidden="true">
        {added ? <Check size={14} /> : <Plus size={14} />}
      </span>
    </button>
  );
});

function MoviePickerRowsSkeleton() {
  const { t } = useI18n();
  return (
    <div role="status" aria-label={t("영화를 검색하는 중")} aria-busy="true">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className={styles.result} aria-hidden="true">
          <div className={`${styles.skeleton} ${styles.resultPoster}`} />
          <span className={styles.resultText}>
            <strong className={styles.skeleton} />
            <small className={styles.skeleton} />
          </span>
          <span className={styles.checkMark} />
        </div>
      ))}
    </div>
  );
}

export function FilmListMoviePicker({
  watchedMovies,
  watchedLogs,
  selected,
  onAdd,
  onToggle,
  standalone = false,
}: {
  watchedMovies: ArchiveMovie[];
  watchedLogs: FilmLog[];
  selected: string[];
  onAdd: (movies: ArchiveMovie[]) => void;
  onToggle: (movie: ArchiveMovie) => void;
  standalone?: boolean;
}) {
  const { t } = useI18n();
  const [source, setSource] = useState<"search" | "watched">(
    watchedMovies.length ? "watched" : "search",
  );
  const {
    searchInput, setSearchInput, resetSearch, debouncedSearchQuery, isSearchReady,
    page, setPage, result, retry,
  } = useMovieSearch({ enabled: !standalone && source === "search" });
  const [sort, setSort] = useState<WatchedSort>("watched-desc");
  const [selectedYear, setSelectedYear] = useState("");
  const [selectedGenre, setSelectedGenre] = useState("");
  const deferredQuery = useDeferredValue(searchInput);
  const sortedWatched = useMemo(
    () => sortWatchedMovies(watchedMovies, watchedLogs, "", sort),
    [watchedMovies, watchedLogs, sort],
  );
  const hasSearchResults = !!searchInput.trim() && result?.status === "success";
  const searchedMovies = useMemo(() => {
    if (source !== "watched") {
      return hasSearchResults ? result.data.data.map(normalizeMovie) : [];
    }
    const term = deferredQuery.trim().toLocaleLowerCase().replace(/\s/g, "");
    return term
      ? sortedWatched.filter((movie) =>
          [movie.title, movie.originalTitle].some((title) =>
            title.toLocaleLowerCase().replace(/\s/g, "").includes(term),
          ),
        )
      : sortedWatched;
  }, [source, sortedWatched, deferredQuery, result, hasSearchResults]);
  const candidateFilters = useMemo(
    () => ({ year: selectedYear, genre: selectedGenre }),
    [selectedYear, selectedGenre],
  );
  const watchedFilterOptions = useMemo(
    () => standalone && source === "watched"
      ? getTierMovieFilterOptions(sortedWatched, candidateFilters)
      : null,
    [standalone, source, sortedWatched, candidateFilters],
  );
  const matchingMovies = useMemo(
    () => standalone && source === "watched"
      ? filterTierMovieCandidates(searchedMovies, candidateFilters)
      : searchedMovies,
    [standalone, source, searchedMovies, candidateFilters],
  );
  const isCatalog = source === "search";
  const yearOptions = watchedFilterOptions?.years ?? catalogYearOptions;
  const genreOptions = watchedFilterOptions
    ? watchedFilterOptions.genres.map((name) => ({ label: name, value: name }))
    : catalogGenreOptions;
  const selectedIds = useMemo(() => new Set(selected), [selected]);
  const viewingLogsByMovieId = useMemo(
    () => new Map(watchedLogs.map((log) => [log.movieId, log])),
    [watchedLogs],
  );
  const unselectedMovies = useMemo(
    () => matchingMovies.filter((movie) => !selectedIds.has(movie.id)),
    [matchingMovies, selectedIds],
  );
  const renderResult = useCallback(
    (movie: ArchiveMovie, index: number) => {
      const log = viewingLogsByMovieId.get(movie.id);
      const caption =
        source === "watched" && log
          ? `${log.watchedOn || t("관람일 미정")} · ${log.rating === null ? t("미평가") : `★ ${log.rating.toFixed(1)}`}`
          : String(movie.year ?? t("개봉일 미정"));
      return (
        <PickerMovieRow
          movie={movie}
          added={selectedIds.has(movie.id)}
          joinAbove={index > 0 && selectedIds.has(matchingMovies[index - 1].id)}
          joinBelow={
            index + 1 < matchingMovies.length && selectedIds.has(matchingMovies[index + 1].id)
          }
          caption={caption}
          onToggle={onToggle}
        />
      );
    },
    [viewingLogsByMovieId, source, selectedIds, matchingMovies, onToggle, t],
  );
  function changeMovieSource(nextSource: typeof source) {
    if (nextSource === source) return;
    setSource(nextSource);
    resetSearch();
    setSelectedYear("");
    setSelectedGenre("");
  }

  return (
    <section
      className={`${styles.picker} ${standalone ? `${styles.root} ${styles.tierPicker}` : ""}`}
      aria-label={standalone ? t("티어표에 영화 추가") : t("리스트에 영화 추가")}
    >
      <div className={styles.pickerHeader}>
        <SlidingGroup className={styles.sourceTabs} label={t("영화 찾기")} value={source}>
          <button
            type="button"
            aria-pressed={source === "watched"}
            onClick={() => changeMovieSource("watched")}
          >
            {t("내가 본 영화")}
          </button>
          <button
            type="button"
            aria-pressed={source === "search"}
            onClick={() => changeMovieSource("search")}
          >
            {t("전체 검색")}
          </button>
        </SlidingGroup>
        <div className={styles.searchField}>
          <Search size={17} aria-hidden="true" />
          <input
            aria-label={standalone ? t("티어표에 추가할 영화 검색") : t("리스트에 추가할 영화 검색")}
            enterKeyHint="done"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (!event.nativeEvent.isComposing) {
                  event.currentTarget.blur();
                }
              }
            }}
            value={searchInput}
            maxLength={100}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={t("영화 제목 검색")}
          />
          <button
            type="button"
            className={styles.clearSearch}
            aria-label={t("검색어 지우기")}
            disabled={!searchInput}
            onClick={resetSearch}
          >
            <X size={16} />
          </button>
        </div>
      </div>
      {source === "watched" && (
        <SlidingGroup className={styles.sortBar} label={t("내가 본 영화 정렬")} value={sort}>
          <button
            type="button"
            aria-pressed={sort.startsWith("watched")}
            aria-label={
              sort === "watched-asc"
                ? t("관람일순, 오래된 순. 최신순으로 변경")
                : t("관람일순, 최신순. 오래된 순으로 변경")
            }
            onClick={() => setSort(sort === "watched-desc" ? "watched-asc" : "watched-desc")}
          >
            {t("관람일순")}{" "}
            {sort.startsWith("watched") &&
              (sort === "watched-desc" ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
          </button>
          <button
            type="button"
            aria-pressed={sort.startsWith("rating")}
            aria-label={
              sort === "rating-asc"
                ? t("내 별점순, 낮은 순. 높은순으로 변경")
                : t("내 별점순, 높은순. 낮은순으로 변경")
            }
            onClick={() => setSort(sort === "rating-desc" ? "rating-asc" : "rating-desc")}
          >
            {t("내 별점순")}{" "}
            {sort.startsWith("rating") &&
              (sort === "rating-desc" ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
          </button>
          <button type="button" aria-pressed={sort === "title"} onClick={() => setSort("title")}>
            {t("가나다순")}
          </button>
          <button
            type="button"
            aria-pressed={sort === "recorded"}
            onClick={() => setSort("recorded")}
          >
            {t("최근 기록순")}
          </button>
        </SlidingGroup>
      )}
      {standalone && (
        <div className={styles.candidateFilterArea}>
          <div className={styles.candidateFilters} role="group" aria-label={t("후보 영화 필터")}>
            <select aria-label={t("개봉 연도")} value={selectedYear} onChange={(event) => setSelectedYear(event.target.value)}>
              <option value="">{t("모든 연도")}</option>
              {yearOptions.map((year) => <option key={year} value={year}>{t("{year}년", { year: year })}</option>)}
            </select>
            <select aria-label={t("장르")} value={selectedGenre} onChange={(event) => setSelectedGenre(event.target.value)}>
              <option value="">{t("모든 장르")}</option>
              {genreOptions.map(({ label, value }) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
            {(selectedYear || selectedGenre) && (
              <button type="button" className={styles.filterReset} onClick={() => { setSelectedYear(""); setSelectedGenre(""); }}>
                {t("초기화")}
              </button>
            )}
          </div>
        </div>
      )}
      {standalone && isCatalog && (
        <TierCatalogResults
          key={JSON.stringify([debouncedSearchQuery, selectedYear, selectedGenre])}
          query={debouncedSearchQuery}
          year={selectedYear}
          genreId={selectedGenre ? Number(selectedGenre) : undefined}
          isSearchReady={isSearchReady}
          selectedIds={selectedIds}
          onAdd={onAdd}
          onToggle={onToggle}
        />
      )}
      {standalone && !isCatalog && (
        <TierWatchedResults
          key={JSON.stringify([deferredQuery, sort, selectedYear, selectedGenre])}
          movies={matchingMovies}
          selectedIds={selectedIds}
          onAdd={onAdd}
          onToggle={onToggle}
        />
      )}
      {!standalone && (
        <>
          <div className={styles.resultMeta}>
            <span>{t("{count}편", { count: matchingMovies.length })}</span>
            <button
              type="button"
              className={styles.textAction}
              disabled={!unselectedMovies.length}
              onClick={() => onAdd(unselectedMovies)}
            >
              {source === "watched" ? t("전체 담기") : t("이 페이지 담기")}
            </button>
          </div>
          <div key={`${source}:${deferredQuery}:${sort}:${page}`} className={styles.results}>
            {source === "search" && !searchInput.trim() ? (
              <p className={styles.pickerMessage}>{t("제목으로 검색해서 영화를 담아보세요.")}</p>
            ) : source === "search" && !result ? (
              <MoviePickerRowsSkeleton />
            ) : source === "search" && result?.status === "error" ? (
              <p className={styles.pickerMessage} role="alert">
                {result.message}{" "}
                <button type="button" onClick={retry}>
                  {t("다시 검색")}
                </button>
              </p>
            ) : !matchingMovies.length ? (
              <p className={styles.pickerMessage}>
                {t("영화가 없어요. 다른 제목이나 전체 검색을 이용해 주세요.")}
              </p>
            ) : (
              <WindowedList
                items={matchingMovies}
                itemKey={movieKey}
                estimate={76}
                renderItem={renderResult}
                label={t("누르면 바로 담기는 영화")}
              />
            )}
          </div>
          {source === "search" && (
            <div className={styles.pickerPagination}>
              <button
                type="button"
                disabled={!hasSearchResults || page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t("이전")}
              </button>
              <span>{hasSearchResults ? t("{page} 페이지", { page }) : "—"}</span>
              <button
                type="button"
                disabled={!hasSearchResults || page >= result.data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("다음")}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
