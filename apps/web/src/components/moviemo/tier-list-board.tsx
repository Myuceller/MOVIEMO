"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from "react";
import { ArrowLeft, ArrowRight, Pencil, Plus, X } from "lucide-react";
import { moveTierMovie } from "@/lib/tier-board-order";
import { defaultTierListRanks, type TierListContent, type TierListItem } from "@/types/tier-list";
import skeleton from "@/components/ui/content-skeleton.module.css";
import styles from "./tier-list-board.module.css";

const rankColors = ["#f5c5b9", "#f7d6b2", "#f6e5b4", "#cce6d3", "#c9dfea", "#ded6ef", "#e5dce0"];
const touchHoldMs = 250;
const movementThreshold = 7;

type DropPosition = { rankId: string | null; index: number };
type DragState = { movieId: string; x: number; y: number; target: DropPosition; isOverBoard: boolean };
type Gesture = {
  pointerId: number;
  movieId: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  isOverBoard: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  target: DropPosition;
};

export function TierListBoardSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.board} role="status" aria-label={t("티어리스트를 불러오는 중")} aria-busy="true">
      {[...defaultTierListRanks, null].map(rank => (
        <div key={rank?.id ?? "unranked"} className={styles.row} aria-hidden="true">
          <div className={styles.rank}>
            <span className={`${styles.rankLabel} ${skeleton.block}`} />
          </div>
          <div className={styles.films}>
            {rank && Array.from({ length: 2 }, (_, column) => (
              <div key={column} className={styles.tile}>
                <div className={styles.posterStatic}>
                  <span className={`${styles.pendingPoster} ${skeleton.block}`} />
                  <span className={styles.movieCaption}>
                    <span className={`${styles.movieTitle} ${skeleton.block}`} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function TierListBoard({ content, editable = false, onChange }: {
  content: TierListContent;
  editable?: boolean;
  onChange?: (content: TierListContent) => void;
}) {
  const { t } = useI18n();
  const [isRankEditorOpen, setRankEditorOpen] = useState(false);
  const rankEditorId = useId();
  const [drag, setDrag] = useState<DragState | null>(null);
  const [selectedMovieId, setSelectedMovieId] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const dragPreviewRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const stopGestureRef = useRef<(() => void) | null>(null);
  const rectsBeforeMoveRef = useRef<Map<string, DOMRect> | null>(null);
  const suppressClickUntilRef = useRef(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLButtonElement | null>(null);

  const draggedMovieId = drag?.movieId;
  const targetRankId = drag?.target.rankId ?? null;
  const targetIndex = drag?.target.index;
  const displayedItems = useMemo(() => draggedMovieId && targetIndex !== undefined
    ? moveTierMovie(content.items, draggedMovieId, targetRankId, targetIndex)
    : content.items, [content.items, draggedMovieId, targetRankId, targetIndex]);
  const selectedItem = content.items.find((item) => item.movie.id === selectedMovieId);
  const draggingItem = content.items.find((item) => item.movie.id === drag?.movieId);

  useEffect(() => () => stopGestureRef.current?.(), []);
  useEffect(() => {
    if (!selectedMovieId) return;
    dialogRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => { if (returnFocusRef.current?.isConnected) returnFocusRef.current.focus(); };
  }, [selectedMovieId]);

  useLayoutEffect(() => {
    const previousRects = rectsBeforeMoveRef.current;
    rectsBeforeMoveRef.current = null;
    if (!previousRects || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    boardRef.current?.querySelectorAll<HTMLElement>("[data-tier-movie]").forEach((element) => {
      const previous = previousRects.get(element.dataset.tierMovie ?? "");
      if (!previous) return;
      const current = element.getBoundingClientRect();
      const deltaX = previous.left - current.left;
      const deltaY = previous.top - current.top;
      if (deltaX || deltaY) {
        element.firstElementChild?.animate(
          [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: "translate(0, 0)" }],
          { duration: 180, easing: "ease-out" },
        );
      }
    });
  }, [drag?.target.rankId, drag?.target.index]);

  function captureMoviePositions() {
    const positions = new Map<string, DOMRect>();
    boardRef.current?.querySelectorAll<HTMLElement>("[data-tier-movie]").forEach((element) => {
      const movieId = element.dataset.tierMovie;
      const rect = element.firstElementChild?.getBoundingClientRect();
      if (!movieId || !rect || rect.bottom < -rect.height || rect.top > window.innerHeight + rect.height) return;
      positions.set(movieId, rect);
    });
    rectsBeforeMoveRef.current = positions;
  }

  function findDropPosition(x: number, y: number, movieId: string): DropPosition | null {
    const row = document.elementsFromPoint(x, y)
      .map((element) => element.closest<HTMLElement>("[data-tier-row]"))
      .find((element) => {
        if (!element || !boardRef.current?.contains(element)) return false;
        const rect = element.getBoundingClientRect();
        return y >= rect.top && y < rect.bottom && x >= rect.left && x < rect.right;
      });
    if (!row) return null;
    const rankIndex = Number(row.dataset.tierRow);
    if (!Number.isInteger(rankIndex) || rankIndex < 0 || rankIndex > content.ranks.length) return null;
    const rankId = rankIndex === content.ranks.length ? null : content.ranks[rankIndex].id;
    const filmGrid = row.querySelector<HTMLElement>("[data-tier-films]");
    if (!filmGrid) return null;
    const gridRect = filmGrid.getBoundingClientRect();
    const pointerX = x - gridRect.left;
    const pointerY = y - gridRect.top;
    const halfRowGap = Number.parseFloat(getComputedStyle(filmGrid).rowGap) / 2;
    const otherMovies = [...filmGrid.querySelectorAll<HTMLElement>("[data-tier-movie]")]
      .filter((element) => element.dataset.tierMovie !== movieId);
    let lower = 0;
    let upper = otherMovies.length;
    // Each line has a fixed tile height. Compare by visual line, then by column.
    while (lower < upper) {
      const middle = Math.floor((lower + upper) / 2);
      const tile = otherMovies[middle];
      const isAboveLine = pointerY < tile.offsetTop - halfRowGap;
      const isWithinLine = pointerY < tile.offsetTop + tile.offsetHeight + halfRowGap;
      const isBeforeTile = pointerX < tile.offsetLeft + tile.offsetWidth / 2;
      if (isAboveLine || (isWithinLine && isBeforeTile)) {
        upper = middle;
      } else {
        lower = middle + 1;
      }
    }
    return { rankId, index: lower };
  }

  function beginPosterGesture(item: TierListItem, pointerId: number, pointerType: "touch" | "pointer", startX: number, startY: number) {
    if (!editable || gestureRef.current) return;
    const rowItems = content.items.filter((entry) => entry.rankId === item.rankId);
    const gesture: Gesture = {
      pointerId, movieId: item.movie.id, startX, startY,
      x: startX, y: startY, active: false, isOverBoard: true, timer: null,
      target: { rankId: item.rankId, index: rowItems.findIndex((entry) => entry.movie.id === item.movie.id) },
    };
    gestureRef.current = gesture;
    let animationFrame = 0;

    function activateDrag() {
      if (gestureRef.current !== gesture || gesture.active) return;
      gesture.active = true;
      captureMoviePositions();
      setDrag({ movieId: gesture.movieId, x: gesture.x, y: gesture.y, target: gesture.target, isOverBoard: gesture.isOverBoard });
      animationFrame = requestAnimationFrame(scrollWhileDragging);
    }
    function updateDropTarget() {
      const target = findDropPosition(gesture.x, gesture.y, gesture.movieId);
      const isOverBoard = !!target;
      const didChangeTarget = !!target && (target.rankId !== gesture.target.rankId || target.index !== gesture.target.index);
      const didChangeBoardEntry = isOverBoard !== gesture.isOverBoard;
      gesture.isOverBoard = isOverBoard;
      if (target && didChangeTarget) {
        captureMoviePositions();
        gesture.target = target;
      }
      if (didChangeTarget || didChangeBoardEntry) {
        setDrag({ movieId: gesture.movieId, x: gesture.x, y: gesture.y, target: gesture.target, isOverBoard: gesture.isOverBoard });
      }
      if (dragPreviewRef.current) {
        dragPreviewRef.current.style.left = `${gesture.x}px`;
        dragPreviewRef.current.style.top = `${gesture.y}px`;
      }
    }
    function scrollWhileDragging() {
      if (!gesture.active || gestureRef.current !== gesture) return;
      const previousScrollY = window.scrollY;
      // 손가락이 멈춰 있어도 스크롤된 위치에서 같은 프레임에 대상 행을 다시 찾는다.
      if (gesture.y < 55) window.scrollBy({ top: -12, behavior: "instant" });
      else if (gesture.y > window.innerHeight - 55) window.scrollBy({ top: 12, behavior: "instant" });
      if (window.scrollY !== previousScrollY) updateDropTarget();
      animationFrame = requestAnimationFrame(scrollWhileDragging);
    }
    function updateGesture(x: number, y: number, preventDefault: () => void) {
      gesture.x = x;
      gesture.y = y;
      const distance = Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY);
      if (!gesture.active && pointerType === "touch" && distance > movementThreshold) {
        finishGesture();
        return;
      }
      if (!gesture.active && pointerType === "pointer" && distance > movementThreshold) activateDrag();
      if (gesture.active) {
        preventDefault();
        updateDropTarget();
      }
    }
    function handleMove(moveEvent: PointerEvent) {
      if (moveEvent.pointerId === gesture.pointerId) updateGesture(moveEvent.clientX, moveEvent.clientY, () => moveEvent.preventDefault());
    }
    function handleTouchMove(moveEvent: TouchEvent) {
      const touch = [...moveEvent.changedTouches].find((entry) => entry.identifier === gesture.pointerId);
      if (touch) updateGesture(touch.clientX, touch.clientY, () => moveEvent.preventDefault());
    }
    function handleUp(upEvent: PointerEvent) {
      if (upEvent.pointerId === gesture.pointerId) finishGesture(upEvent);
    }
    function handleCancel(cancelEvent: PointerEvent) {
      if (cancelEvent.pointerId === gesture.pointerId) finishGesture();
    }
    function handleTouchEnd(endEvent: TouchEvent) {
      const touch = [...endEvent.changedTouches].find((entry) => entry.identifier === gesture.pointerId);
      if (touch) finishGesture(touch);
    }
    function handleTouchCancel(cancelEvent: TouchEvent) {
      if ([...cancelEvent.changedTouches].some((touch) => touch.identifier === gesture.pointerId)) finishGesture();
    }
    function finishGesture(releasePoint?: PointerEvent | Touch) {
      if (gesture.timer) clearTimeout(gesture.timer);
      cancelAnimationFrame(animationFrame);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchCancel);
      window.removeEventListener("blur", handleBlur);
      if (gesture.active) suppressClickUntilRef.current = performance.now() + 400;
      if (gesture.active && releasePoint) {
        const target = findDropPosition(releasePoint.clientX, releasePoint.clientY, gesture.movieId);
        if (target) {
          const items = moveTierMovie(content.items, gesture.movieId, target.rankId, target.index);
          onChange?.({ ...content, items });
        }
      }
      gestureRef.current = null;
      stopGestureRef.current = null;
      setDrag(null);
    }
    function handleBlur() { finishGesture(); }
    if (pointerType === "touch") {
      window.addEventListener("touchmove", handleTouchMove, { passive: false });
      window.addEventListener("touchend", handleTouchEnd);
      window.addEventListener("touchcancel", handleTouchCancel);
    } else {
      window.addEventListener("pointermove", handleMove, { passive: false });
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleCancel);
    }
    window.addEventListener("blur", handleBlur);
    stopGestureRef.current = finishGesture;
    if (pointerType === "touch") gesture.timer = setTimeout(activateDrag, touchHoldMs);
  }
  function handlePosterPointerDown(event: ReactPointerEvent<HTMLButtonElement>, item: TierListItem) {
    if (event.pointerType === "touch" || event.button !== 0) return;
    beginPosterGesture(item, event.pointerId, "pointer", event.clientX, event.clientY);
  }
  function handlePosterTouchStart(event: ReactTouchEvent<HTMLButtonElement>, item: TierListItem) {
    const touch = event.changedTouches[0];
    if (touch) beginPosterGesture(item, touch.identifier, "touch", touch.clientX, touch.clientY);
  }

  function addRank() {
    const existingRankIds = new Set(content.ranks.map(rank => rank.id));
    const existingRankNames = new Set(content.ranks.map(rank => rank.name.trim()));
    let idNumber = 1;
    while (existingRankIds.has(`rank-${idNumber}`)) idNumber += 1;
    let nameNumber = content.ranks.length + 1;
    while (existingRankNames.has(`등급 ${nameNumber}`)) nameNumber += 1;
    const rank = { id: `rank-${idNumber}`, name: `등급 ${nameNumber}` };
    onChange?.({ ...content, ranks: [...content.ranks, rank] });
  }
  function moveRank(rankId: string, direction: -1 | 1) {
    const currentIndex = content.ranks.findIndex((rank) => rank.id === rankId);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= content.ranks.length) return;
    const ranks = [...content.ranks];
    [ranks[currentIndex], ranks[targetIndex]] = [ranks[targetIndex], ranks[currentIndex]];
    onChange?.({ ...content, ranks });
  }
  function removeRank(rankId: string) {
    onChange?.({ ...content, ranks: content.ranks.filter((rank) => rank.id !== rankId), items: content.items.map((item) => item.rankId === rankId ? { ...item, rankId: null } : item) });
  }
  function moveSelectedMovie(rankId: string | null, position: number) {
    if (!selectedItem) return;
    onChange?.({ ...content, items: moveTierMovie(content.items, selectedItem.movie.id, rankId, position) });
    setSelectedMovieId(null);
  }
  function handlePosterClick(event: ReactMouseEvent<HTMLButtonElement>, movieId: string) {
    if (gestureRef.current?.active || (event.detail > 0 && event.timeStamp < suppressClickUntilRef.current)) {
      event.preventDefault();
      return;
    }
    returnFocusRef.current = event.currentTarget;
    setSelectedMovieId(movieId);
  }

  const selectedTierItems = selectedItem ? content.items.filter((item) => item.rankId === selectedItem.rankId) : [];
  const selectedIndex = selectedTierItems.findIndex((item) => item.movie.id === selectedMovieId);

  return <>
    {onChange && <div className={styles.boardToolbar}>
      <div className={styles.rankHeading}>
        <h3>{t("티어")}</h3>
        <div className={styles.rankActions}>
          <button type="button" disabled={!editable || content.ranks.length >= 20} onClick={addRank}>
            <Plus size={16} aria-hidden="true" /> {t("티어 추가")}
          </button>
          <button type="button" disabled={!editable} aria-expanded={isRankEditorOpen} aria-controls={rankEditorId}
            onClick={() => setRankEditorOpen(open => !open)}>
            <Pencil size={16} aria-hidden="true" /> {t("티어 수정")}
          </button>
        </div>
      </div>
      <p className={styles.hint}>
        <span className={styles.pointerHint}>{t("포스터를 끌어 옮겨보세요")}</span>
        <span className={styles.touchHint}>{t("포스터를 길게 눌러 옮겨보세요")}</span>
      </p>
      <div id={rankEditorId} className={styles.rankManagerList} hidden={!isRankEditorOpen}>
        {content.ranks.map((rank, index) => <div className={styles.rankManagerRow} key={rank.id}>
          <span>{rank.name || t("이름 없는 티어")}</span>
          <div>
            <button type="button" disabled={index === 0} onClick={() => moveRank(rank.id, -1)} aria-label={t("{name} 위로 이동", { name: rank.name })}>↑</button>
            <button type="button" disabled={index === content.ranks.length - 1} onClick={() => moveRank(rank.id, 1)} aria-label={t("{name} 아래로 이동", { name: rank.name })}>↓</button>
            <button type="button" disabled={content.ranks.length === 1} onClick={() => removeRank(rank.id)} aria-label={t("{name} 삭제", { name: rank.name })}>{t("삭제")}</button>
          </div>
        </div>)}
      </div>
    </div>}
    <div ref={boardRef} className={styles.board}>
      {[...content.ranks, { id: "", name: t("미분류") }].map((rank, index) => {
        const rankId = rank.id || null;
        const items = displayedItems.filter((item) => item.rankId === rankId);
        const hasMovies = items.length > 0;
        const movesBetweenTiers = draggingItem && draggingItem.rankId !== targetRankId;
        const keepsDragSource = movesBetweenTiers && draggingItem.rankId === rankId;
        // Touch events keep their original target even after the preview enters another tier.
        if (keepsDragSource) items.push(draggingItem);
        return <section
          key={rank.id || "unranked"}
          className={styles.row}
          data-tier-row={index}
          data-drop-active={(drag?.isOverBoard && targetRankId === rankId) || undefined}
        >
          <div className={styles.rank} style={{ backgroundColor: rankId ? rankColors[index % rankColors.length] : "#f1f1f3" }}>
            <div className={styles.rankLabel} data-rank-name={editable && rankId ? rank.name : undefined}>
              {editable && rankId
                ? <textarea
                    aria-label={t("{name} 등급 이름", { name: rank.name || t("이름 없는") })}
                    value={rank.name}
                    maxLength={30}
                    rows={1}
                    spellCheck={false}
                    onChange={(event) => onChange?.({
                      ...content,
                      ranks: content.ranks.map((entry) => entry.id === rankId ? { ...entry, name: event.target.value } : entry),
                    })}
                  />
                : <strong>{rank.name}</strong>}
            </div>
          </div>
          <div className={styles.films} data-tier-films>
            {items.map((item) => {
              const isDraggedMovie = draggedMovieId === item.movie.id;
              const isDragSource = isDraggedMovie && keepsDragSource;
              const isPlaceholder = isDraggedMovie && !isDragSource;
              const isCrossTierPlaceholder = isPlaceholder && movesBetweenTiers;
              const posterContent = <>
                <Image src={item.movie.poster} alt="" width={120} height={180} sizes="84px" draggable={false} />
                <span className={styles.movieCaption}>
                  <span className={styles.movieTitle}>{item.movie.title}</span>
                </span>
              </>;
              return <div
                key={item.movie.id}
                className={styles.tile}
                data-tier-movie={isDragSource ? undefined : item.movie.id}
                data-drag-source={isDragSource || undefined}
                data-placeholder={isPlaceholder || undefined}
                aria-hidden={(isDragSource || isCrossTierPlaceholder) || undefined}
                title={item.movie.title}
              >
                {editable && !isCrossTierPlaceholder
                  ? <button
                      type="button"
                      className={styles.posterButton}
                      aria-label={t("{title} 순서 또는 티어 이동", { title: item.movie.title })}
                      tabIndex={isDragSource ? -1 : undefined}
                      onPointerDown={(event) => handlePosterPointerDown(event, item)}
                      onTouchStart={(event) => handlePosterTouchStart(event, item)}
                      onContextMenu={(event) => event.preventDefault()}
                      onClick={(event) => handlePosterClick(event, item.movie.id)}
                    >{posterContent}</button>
                  : <div className={styles.posterStatic}>{posterContent}</div>}
              </div>;
            })}
            {!hasMovies && <span className={styles.emptyRow}>{drag ? t("여기에 놓기") : t("아직 영화가 없어요")}</span>}
          </div>
        </section>;
      })}
    </div>
    {drag && draggingItem && <div ref={dragPreviewRef} className={styles.dragPreview} style={{ left: drag.x, top: drag.y }} aria-hidden="true"><Image src={draggingItem.movie.poster} alt="" width={120} height={180} sizes="84px" /></div>}
    {selectedItem && <div className={styles.dialogBackdrop} onClick={() => setSelectedMovieId(null)}>
      <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-label={t("{title} 이동", { title: selectedItem.movie.title })} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
        if (event.key === "Escape") { setSelectedMovieId(null); return; }
        if (event.key !== "Tab") return;
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        if (!buttons.length) return;
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons[buttons.length - 1].focus(); }
        else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) { event.preventDefault(); buttons[0].focus(); }
      }}>
        <div className={styles.dialogHeading}><div><strong>{selectedItem.movie.title}</strong><p>{t("티어와 순서를 선택해 주세요.")}</p></div><button type="button" aria-label={t("닫기")} onClick={() => setSelectedMovieId(null)}><X size={18} /></button></div>
        <div className={styles.orderActions}>
          <button type="button" disabled={selectedIndex <= 0} onClick={() => moveSelectedMovie(selectedItem.rankId, selectedIndex - 1)}><ArrowLeft size={16} /> {t("앞으로")}</button>
          <button type="button" disabled={selectedIndex >= selectedTierItems.length - 1} onClick={() => moveSelectedMovie(selectedItem.rankId, selectedIndex + 1)}><ArrowRight size={16} /> {t("뒤로")}</button>
        </div>
        <div className={styles.destinationLabel}>{t("다른 티어로 이동")}</div>
        <div className={styles.destinations}>{[...content.ranks, { id: "", name: t("미분류") }].map((rank) => {
          const rankId = rank.id || null;
          return <button type="button" key={rank.id || "unranked"} disabled={rankId === selectedItem.rankId} onClick={() => moveSelectedMovie(rankId, content.items.filter((item) => item.rankId === rankId).length)}>{rank.name}</button>;
        })}</div>
      </div>
    </div>}
  </>;
}
