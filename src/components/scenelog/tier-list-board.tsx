"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
import { moveTierMovie } from "@/lib/tier-board-order";
import type { TierListContent, TierListItem } from "@/types/tier-list";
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

export function TierListBoard({ content, editable = false, onChange }: {
  content: TierListContent;
  editable?: boolean;
  onChange?: (content: TierListContent) => void;
}) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const [openRankMenuId, setOpenRankMenuId] = useState<string | null>(null);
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
    if (!openRankMenuId) return;
    function closeMenuOutsideRank(event: PointerEvent) {
      const target = event.target;
      const rank = target instanceof Element ? target.closest("[data-tier-rank]") : null;
      if (rank?.getAttribute("data-tier-rank") !== openRankMenuId) setOpenRankMenuId(null);
    }
    document.addEventListener("pointerdown", closeMenuOutsideRank);
    return () => document.removeEventListener("pointerdown", closeMenuOutsideRank);
  }, [openRankMenuId]);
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
      if (deltaX || deltaY) element.animate([{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: "translate(0, 0)" }], { duration: 180, easing: "ease-out" });
    });
  }, [drag?.target.rankId, drag?.target.index]);

  function captureMoviePositions() {
    const positions = new Map<string, DOMRect>();
    const railRects = new Map<HTMLElement, DOMRect>();
    boardRef.current?.querySelectorAll<HTMLElement>("[data-tier-movie]").forEach((element) => {
      const rail = element.parentElement;
      if (!rail || !element.dataset.tierMovie) return;
      let railRect = railRects.get(rail);
      if (!railRect) {
        railRect = rail.getBoundingClientRect();
        railRects.set(rail, railRect);
      }
      if (railRect.bottom < 0 || railRect.top > window.innerHeight) return;
      const leftInRail = element.offsetLeft - rail.offsetLeft;
      if (leftInRail + element.offsetWidth < rail.scrollLeft - 120 || leftInRail > rail.scrollLeft + rail.clientWidth + 120) return;
      positions.set(element.dataset.tierMovie, element.getBoundingClientRect());
    });
    rectsBeforeMoveRef.current = positions;
  }

  function findDropPosition(x: number, y: number, movieId: string): DropPosition | null {
    const row = document.elementsFromPoint(x, y)
      .map((element) => element.closest<HTMLElement>("[data-tier-row]"))
      .find((element) => element && boardRef.current?.contains(element));
    if (!row) return null;
    const rankIndex = Number(row.dataset.tierRow);
    if (!Number.isInteger(rankIndex) || rankIndex < 0 || rankIndex > content.ranks.length) return null;
    const rankId = rankIndex === content.ranks.length ? null : content.ranks[rankIndex].id;
    const otherMovies = [...row.querySelectorAll<HTMLElement>("[data-tier-movie]")]
      .filter((element) => element.dataset.tierMovie !== movieId);
    let lower = 0;
    let upper = otherMovies.length;
    while (lower < upper) {
      const middle = Math.floor((lower + upper) / 2);
      const rect = otherMovies[middle].getBoundingClientRect();
      if (x < rect.left + rect.width / 2) upper = middle;
      else lower = middle + 1;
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
      suppressClickUntilRef.current = Date.now() + 700;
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
      const row = document.elementsFromPoint(gesture.x, gesture.y)
        .map((element) => element.closest<HTMLElement>("[data-tier-row]"))
        .find((element) => element && boardRef.current?.contains(element));
      const rail = row?.querySelector<HTMLElement>("[data-tier-rail]");
      let didScroll = false;
      if (rail) {
        const rect = rail.getBoundingClientRect();
        const previousScrollLeft = rail.scrollLeft;
        if (gesture.x > rect.right - 35) rail.scrollLeft += 12;
        else if (gesture.x < rect.left + 35) rail.scrollLeft -= 12;
        didScroll = rail.scrollLeft !== previousScrollLeft;
      }
      const previousScrollY = window.scrollY;
      if (gesture.y < 55) window.scrollBy(0, -12);
      else if (gesture.y > window.innerHeight - 55) window.scrollBy(0, 12);
      if (didScroll || window.scrollY !== previousScrollY) updateDropTarget();
      animationFrame = requestAnimationFrame(scrollWhileDragging);
    }
    function updateGesture(x: number, y: number, preventDefault: () => void) {
      gesture.x = x;
      gesture.y = y;
      const distance = Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY);
      if (!gesture.active && pointerType === "touch" && distance > movementThreshold) {
        finishGesture(false);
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
      if (upEvent.pointerId === gesture.pointerId) finishGesture(true);
    }
    function handleCancel(cancelEvent: PointerEvent) {
      if (cancelEvent.pointerId === gesture.pointerId) finishGesture(false);
    }
    function handleTouchEnd(endEvent: TouchEvent) {
      if ([...endEvent.changedTouches].some((touch) => touch.identifier === gesture.pointerId)) finishGesture(true);
    }
    function handleTouchCancel(cancelEvent: TouchEvent) {
      if ([...cancelEvent.changedTouches].some((touch) => touch.identifier === gesture.pointerId)) finishGesture(false);
    }
    function finishGesture(commit: boolean) {
      if (gesture.timer) clearTimeout(gesture.timer);
      cancelAnimationFrame(animationFrame);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchCancel);
      window.removeEventListener("blur", handleBlur);
      if (gesture.active) suppressClickUntilRef.current = Date.now() + 400;
      if (gesture.active && commit && gesture.isOverBoard) {
        onChange?.({ ...content, items: moveTierMovie(content.items, gesture.movieId, gesture.target.rankId, gesture.target.index) });
      }
      gestureRef.current = null;
      stopGestureRef.current = null;
      setDrag(null);
    }
    function handleBlur() { finishGesture(false); }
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
    stopGestureRef.current = () => finishGesture(false);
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

  function moveRank(rankId: string, direction: -1 | 1) {
    const currentIndex = content.ranks.findIndex((rank) => rank.id === rankId);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= content.ranks.length) return;
    const ranks = [...content.ranks];
    [ranks[currentIndex], ranks[targetIndex]] = [ranks[targetIndex], ranks[currentIndex]];
    onChange?.({ ...content, ranks });
    setOpenRankMenuId(null);
  }
  function removeRank(rankId: string) {
    onChange?.({ ...content, ranks: content.ranks.filter((rank) => rank.id !== rankId), items: content.items.map((item) => item.rankId === rankId ? { ...item, rankId: null } : item) });
    setOpenRankMenuId(null);
  }
  function moveSelectedMovie(rankId: string | null, position: number) {
    if (!selectedItem) return;
    onChange?.({ ...content, items: moveTierMovie(content.items, selectedItem.movie.id, rankId, position) });
    setSelectedMovieId(null);
  }
  const selectedTierItems = selectedItem ? content.items.filter((item) => item.rankId === selectedItem.rankId) : [];
  const selectedIndex = selectedTierItems.findIndex((item) => item.movie.id === selectedMovieId);

  return <>
    {editable && <p className={styles.hint}>포스터를 끌어 순서와 티어를 바꿔보세요. 터치 화면에서는 잠시 누른 뒤 움직여 주세요.</p>}
    <div ref={boardRef} className={styles.board}>
      {[...content.ranks, { id: "", name: "미분류" }].map((rank, index) => {
        const rankId = rank.id || null;
        const items = displayedItems.filter((item) => item.rankId === rankId);
        return <section key={rank.id || "unranked"} className={styles.row} data-tier-row={index} data-drop-active={!!drag?.isOverBoard && drag.target.rankId === rankId || undefined}>
          <div className={styles.rank} data-tier-rank={rankId ?? undefined} style={{ backgroundColor: rankId ? rankColors[index % rankColors.length] : "#f1f1f3" }} onBlur={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpenRankMenuId(null);
          }} onKeyDown={(event) => { if (event.key === "Escape") setOpenRankMenuId(null); }}>
            {editable && rankId ? <>
              <div className={styles.rankNameEditor}>
                <textarea aria-label={`${rank.name || "이름 없는"} 등급 이름`} value={rank.name} maxLength={30} rows={Math.min(6, Math.max(1, Math.ceil(Array.from(rank.name).length / 5)))} spellCheck={false} onChange={(event) => onChange?.({ ...content, ranks: content.ranks.map((entry) => entry.id === rankId ? { ...entry, name: event.target.value } : entry) })} />
              </div>
              <div className={styles.rankActions}>
                <span className={styles.rankEditHint} aria-hidden="true"><Pencil size={12} /><span className={styles.rankHintEditing}>수정 중</span></span>
                <button type="button" className={styles.rankMenuButton} aria-label={`${rank.name || "이름 없는"} 등급 메뉴`} aria-expanded={openRankMenuId === rankId} aria-haspopup="menu" onClick={() => setOpenRankMenuId(openRankMenuId === rankId ? null : rankId)}><MoreHorizontal size={18} /></button>
              </div>
              {openRankMenuId === rankId && <div className={styles.rankMenu} role="menu">
                <button type="button" role="menuitem" disabled={index === 0} onClick={() => moveRank(rankId, -1)}><ArrowUp size={15} /> 위로 이동</button>
                <button type="button" role="menuitem" disabled={index === content.ranks.length - 1} onClick={() => moveRank(rankId, 1)}><ArrowDown size={15} /> 아래로 이동</button>
                <button type="button" role="menuitem" disabled={content.ranks.length === 1} onClick={() => removeRank(rankId)}><Trash2 size={15} /> 등급 삭제</button>
              </div>}
            </> : <strong>{rank.name}</strong>}
          </div>
          <div className={styles.films} data-tier-rail>
            {items.map((item) => {
              const isPlaceholder = drag?.movieId === item.movie.id;
              return <div key={item.movie.id} className={styles.tile} data-tier-movie={item.movie.id} data-placeholder={isPlaceholder || undefined}>
                {editable ? <button type="button" className={styles.posterButton} aria-label={`${item.movie.title} 순서 또는 티어 이동`} onPointerDown={(event) => handlePosterPointerDown(event, item)} onTouchStart={(event) => handlePosterTouchStart(event, item)} onContextMenu={(event) => event.preventDefault()} onClick={(event) => {
                  if (Date.now() < suppressClickUntilRef.current) { event.preventDefault(); return; }
                  returnFocusRef.current = event.currentTarget;
                  setSelectedMovieId(item.movie.id);
                }}><Image src={item.movie.poster} alt="" width={120} height={180} sizes="100px" draggable={false} /><span>{item.movie.title}</span></button> : <div className={styles.posterStatic}><Image src={item.movie.poster} alt="" width={120} height={180} sizes="100px" /><span>{item.movie.title}</span></div>}
              </div>;
            })}
            {!items.length && <span className={styles.emptyRow}>{drag ? "여기에 놓기" : "아직 영화가 없어요"}</span>}
          </div>
        </section>;
      })}
    </div>
    {drag && draggingItem && <div ref={dragPreviewRef} className={styles.dragPreview} style={{ left: drag.x, top: drag.y }} aria-hidden="true"><Image src={draggingItem.movie.poster} alt="" width={120} height={180} sizes="100px" /></div>}
    {selectedItem && <div className={styles.dialogBackdrop} onClick={() => setSelectedMovieId(null)}>
      <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-label={`${selectedItem.movie.title} 이동`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
        if (event.key === "Escape") { setSelectedMovieId(null); return; }
        if (event.key !== "Tab") return;
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        if (!buttons.length) return;
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons[buttons.length - 1].focus(); }
        else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) { event.preventDefault(); buttons[0].focus(); }
      }}>
        <div className={styles.dialogHeading}><div><strong>{selectedItem.movie.title}</strong><p>티어와 순서를 선택해 주세요.</p></div><button type="button" aria-label="닫기" onClick={() => setSelectedMovieId(null)}><X size={18} /></button></div>
        <div className={styles.orderActions}>
          <button type="button" disabled={selectedIndex <= 0} onClick={() => moveSelectedMovie(selectedItem.rankId, selectedIndex - 1)}><ArrowLeft size={16} /> 앞으로</button>
          <button type="button" disabled={selectedIndex >= selectedTierItems.length - 1} onClick={() => moveSelectedMovie(selectedItem.rankId, selectedIndex + 1)}><ArrowRight size={16} /> 뒤로</button>
        </div>
        <div className={styles.destinationLabel}>다른 티어로 이동</div>
        <div className={styles.destinations}>{[...content.ranks, { id: "", name: "미분류" }].map((rank) => {
          const rankId = rank.id || null;
          return <button type="button" key={rank.id || "unranked"} disabled={rankId === selectedItem.rankId} onClick={() => moveSelectedMovie(rankId, content.items.filter((item) => item.rankId === rankId).length)}>{rank.name}</button>;
        })}</div>
      </div>
    </div>}
  </>;
}
