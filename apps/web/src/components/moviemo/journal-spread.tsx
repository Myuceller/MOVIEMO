"use client";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Trash2 } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmLog } from "@/lib/scene-model";
import {
  getJournalItemHeight,
  getItemsForPage,
  placeItemOnSpread,
  getSpreadItems,
  type FilmJournal,
  type JournalItem,
} from "@/lib/journal-model";
import { drawJournalPage, loadJournalMedia, TEXT_LINE_HEIGHT } from "@/lib/journal-render";
import { journalFontFamily } from "@/lib/journal-fonts";
import { newId } from "@/lib/id";
import styles from "./film-journal.module.css";
export type JournalTool = "select" | "pen" | "marker" | "hand";
type Point = { x: number; y: number };
const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const handleNames = [
  defineMessage("왼쪽 위"),
  defineMessage("위"),
  defineMessage("오른쪽 위"),
  defineMessage("오른쪽"),
  defineMessage("오른쪽 아래"),
  defineMessage("아래"),
  defineMessage("왼쪽 아래"),
  defineMessage("왼쪽"),
];
export function JournalSpread({
  book,
  start,
  movies,
  logs,
  selected,
  tool,
  penColor,
  penSize,
  onPlace,
  onSelect,
  onDelete,
  onEditPhoto,
  locked,
  side,
}: {
  book: FilmJournal;
  start: number;
  movies: ArchiveMovie[];
  logs: FilmLog[];
  selected: string | null;
  tool: JournalTool;
  penColor: string;
  penSize: number;
  locked?: boolean;
  side?: 0 | 1;
  onPlace: (item: JournalItem) => void;
  onSelect: (id: string | null, side: number) => void;
  onDelete: (id: string) => void;
  onEditPhoto: () => void;
}) {
  const { t } = useI18n();
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [draft, setDraft] = useState<JournalItem | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const drag = useRef<{ item: JournalItem; point: Point; mode: string } | null>(null);
  const stroke = useRef<Point[] | null>(null);
  const latest = useRef<JournalItem | null>(null);
  const items = getSpreadItems(book, start);
  const visibleBook = draft ? placeItemOnSpread(book, start, draft) : book;
  const editingItem = items.find((item) => item.id === editing?.id);
  useEffect(() => {
    let disposed = false;
    void loadJournalMedia(movies, getSpreadItems(visibleBook, start))
      .then((images) => {
        if (disposed || !canvas.current) {
          return;
        }
        const ctx = canvas.current.getContext("2d")!;
        ctx.setTransform(2, 0, 0, 2, 0, 0);
        ctx.clearRect(0, 0, 900, 600);
        for (let side = 0; side < 2; side++) {
          const page = visibleBook.pages[start + side];
          if (!page) {
            continue;
          }
          ctx.save();
          ctx.translate(side * 450, 0);
          drawJournalPage(
            ctx,
            {
              ...page,
              items: getItemsForPage(visibleBook, start + side).filter(
                (item) => item.id !== editing?.id,
              ),
            },
            movies,
            logs,
            images,
            start + side + 1,
          );
          ctx.restore();
        }
        setError("");
      })
      .catch((reason) => {
        if (!disposed) {
          setError(reason.message);
        }
      });
    return () => {
      disposed = true;
    };
  }, [visibleBook, start, movies, logs, editing?.id]);
  function getPointerPosition(event: { clientX: number; clientY: number }): Point {
    const rect = surface.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 2,
      y: (event.clientY - rect.top) / rect.height,
    };
  }
  function beginItemDrag(event: PointerEvent<HTMLElement>, item: JournalItem, mode = "move") {
    if (tool !== "select" || locked || event.button !== 0 || editing) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onSelect(item.id, item.x + item.width / 2 >= 1 ? 1 : 0);
    drag.current = { item, point: getPointerPosition(event), mode };
    latest.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function updateItemDrag(event: PointerEvent<HTMLElement>) {
    if (!drag.current) {
      return;
    }
    const { item, point: origin, mode } = drag.current;
    const current = getPointerPosition(event);
    let dx = current.x - origin.x;
    let dy = current.y - origin.y;
    let next = { ...item };
    if (mode === "move") {
      next.x += dx;
      next.y += dy;
    } else {
      const rotationRadians = (item.rotation * Math.PI) / 180;
      const rotatedDeltaX =
        dx * 450 * Math.cos(rotationRadians) + dy * 600 * Math.sin(rotationRadians);
      const rotatedDeltaY =
        -dx * 450 * Math.sin(rotationRadians) + dy * 600 * Math.cos(rotationRadians);
      dx = rotatedDeltaX / 450;
      dy = rotatedDeltaY / 600;
      const previousHeight = getJournalItemHeight(item);
      let width = item.width;
      let height = previousHeight;
      if (mode.includes("e")) {
        width += dx;
      }
      if (mode.includes("w")) {
        width -= dx;
      }
      if (mode.includes("s")) {
        height += dy;
      }
      if (mode.includes("n")) {
        height -= dy;
      }
      width = Math.max(0.07, Math.min(1.9, width));
      height = Math.max(0.025, Math.min(0.98, height));
      if (item.kind === "stamp" || item.kind === "photo") {
        const ratio = previousHeight / item.width;
        if (mode === "n" || mode === "s") {
          width = height / ratio;
        } else {
          height = width * ratio;
        }
        if (height > 0.98) {
          height = 0.98;
          width = height / ratio;
        }
      }
      next = {
        ...item,
        width,
        height,
        x: item.x + (mode.includes("w") ? item.width - width : 0),
        y: item.y + (mode.includes("n") ? previousHeight - height : 0),
      };
    }
    next.x = Math.max(0, Math.min(2 - next.width, next.x));
    next.y = Math.max(0, Math.min(1 - getJournalItemHeight(next), next.y));
    latest.current = next;
    setDraft(next);
  }
  function finishItemDrag() {
    if (drag.current && latest.current) {
      onPlace(latest.current);
    }
    drag.current = null;
    latest.current = null;
    setDraft(null);
  }
  function createDrawingItem(points: Point[]): JournalItem {
    const padX = penSize / 450;
    const padY = penSize / 600;
    const minX = Math.max(0, Math.min(...points.map((p) => p.x)) - padX);
    const minY = Math.max(0, Math.min(...points.map((p) => p.y)) - padY);
    const width = Math.max(0.02, Math.min(2, Math.max(...points.map((p) => p.x)) + padX) - minX);
    const height = Math.max(0.02, Math.min(1, Math.max(...points.map((p) => p.y)) + padY) - minY);
    return {
      id: latest.current?.id ?? newId(),
      kind: "drawing",
      x: minX,
      y: minY,
      width,
      height,
      rotation: 0,
      color: penColor,
      penWidth: penSize,
      opacity: tool === "marker" ? 0.32 : 1,
      z: Math.max(0, ...items.map((item) => item.z ?? 0)) + 1,
      points: points.map((p) => ({ x: (p.x - minX) / width, y: (p.y - minY) / height })),
    };
  }
  function finishEdit(save: boolean) {
    if (save && editingItem && editing && editing.text !== editingItem.text) {
      onPlace({ ...editingItem, text: editing.text });
    }
    setEditing(null);
  }
  return (
    <div
      ref={surface}
      className={styles.spreadEditor}
      data-tool={tool}
      data-single={side === undefined ? undefined : side}
      style={side === 1 ? { marginLeft: "-100%" } : undefined}
    >
      <canvas
        ref={canvas}
        width={1800}
        height={1200}
        aria-label={t("{first}–{last}쪽 다이어리 편집 영역", { first: start + 1, last: start + 2 })}
      />
      {!locked &&
        tool === "select" &&
        items.map((original) => {
          const item = draft?.id === original.id ? draft : original;
          const label =
            item.kind === "stamp"
              ? t("{title} 우표", { title: movies.find(movie => movie.id === item.movieId)?.title ?? t("영화") })
              : item.kind === "text"
                ? t("문장: {text}", { text: item.text?.slice(0, 30) ?? "" })
                : item.kind === "photo"
                  ? t("사진")
                  : t("그림");
          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              aria-label={t("{label} 선택", { label })}
              className={styles.objectBox}
              data-selected={selected === item.id}
              style={{
                left: `${item.x * 50}%`,
                top: `${item.y * 100}%`,
                width: `${item.width * 50}%`,
                height: `${getJournalItemHeight(item) * 100}%`,
                transform: `rotate(${item.rotation}deg)`,
                zIndex: selected === item.id ? 10 : 2,
              }}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(item.id, item.x + item.width / 2 >= 1 ? 1 : 0);
              }}
              onDoubleClick={() =>
                item.kind === "text"
                  ? setEditing({ id: item.id, text: item.text ?? "" })
                  : item.kind === "photo"
                    ? onEditPhoto()
                    : undefined
              }
              onPointerDown={(event) => beginItemDrag(event, item)}
              onPointerMove={updateItemDrag}
              onPointerUp={finishItemDrag}
              onPointerCancel={() => {
                drag.current = null;
                setDraft(null);
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) {
                  return;
                }
                const step = event.shiftKey ? 0.05 : 0.01;
                const dirs: Record<string, Point> = {
                  ArrowLeft: { x: -step, y: 0 },
                  ArrowRight: { x: step, y: 0 },
                  ArrowUp: { x: 0, y: -step },
                  ArrowDown: { x: 0, y: step },
                };
                if (dirs[event.key]) {
                  event.preventDefault();
                  onPlace({
                    ...item,
                    x: item.x + dirs[event.key].x,
                    y: item.y + dirs[event.key].y,
                  });
                }
                if (event.key === "Delete" || event.key === "Backspace") {
                  event.preventDefault();
                  onDelete(item.id);
                }
                if (event.key === "Enter" && item.kind === "text") {
                  event.preventDefault();
                  setEditing({ id: item.id, text: item.text ?? "" });
                }
              }}
            >
              {selected === item.id && !editing && !draft && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={t("페이지에서 선택한 조각 삭제")}
                  title={t("삭제")}
                  className={styles.deleteHandle}
                  data-below={item.y < 0.08 ? "true" : undefined}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDelete(item.id);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}
              {selected === item.id &&
                !editing &&
                handles.map((handle, index) => (
                  <button
                    key={handle}
                    type="button"
                    tabIndex={-1}
                    aria-label={t("{handle} 크기 조절", { handle: t(handleNames[index]) })}
                    className={styles.resizeHandle}
                    data-handle={handle}
                    onPointerDown={(event) => beginItemDrag(event, item, handle)}
                    onPointerMove={(event) => {
                      event.stopPropagation();
                      updateItemDrag(event);
                    }}
                    onPointerUp={(event) => {
                      event.stopPropagation();
                      finishItemDrag();
                    }}
                  />
                ))}
            </div>
          );
        })}
      {!locked && tool !== "hand" && (
        <div
          className={styles.inkSurface}
          data-drawing={tool === "pen" || tool === "marker"}
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return;
            }
            const p = getPointerPosition(event);
            onSelect(null, p.x >= 1 ? 1 : 0);
            if (tool !== "pen" && tool !== "marker") {
              return;
            }
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            stroke.current = [p];
            latest.current = createDrawingItem([p]);
            setDraft(latest.current);
          }}
          onPointerMove={(event) => {
            if (!stroke.current) {
              return;
            }
            const p = getPointerPosition(event);
            p.x = Math.max(0.01, Math.min(1.99, p.x));
            p.y = Math.max(0.01, Math.min(0.99, p.y));
            const last = stroke.current[stroke.current.length - 1];
            if (Math.hypot((p.x - last.x) * 450, (p.y - last.y) * 600) < 1.2) {
              return;
            }
            stroke.current.push(p);
            latest.current = createDrawingItem(stroke.current);
            setDraft(latest.current);
          }}
          onPointerUp={() => {
            if (stroke.current && latest.current) {
              onPlace(latest.current);
            }
            stroke.current = null;
            latest.current = null;
            setDraft(null);
          }}
          onPointerCancel={() => {
            stroke.current = null;
            latest.current = null;
            setDraft(null);
          }}
        />
      )}
      {editing && editingItem && (
        <textarea
          key={editing.id}
          autoFocus
          aria-label={t("페이지에서 문장 편집")}
          className={styles.inlineText}
          value={editing.text}
          maxLength={3000}
          style={{
            left: `${editingItem.x * 50}%`,
            top: `${editingItem.y * 100}%`,
            width: `${editingItem.width * 50}%`,
            height: `${getJournalItemHeight(editingItem) * 100}%`,
            transform: `rotate(${editingItem.rotation}deg)`,
            fontFamily: journalFontFamily(editingItem.font),
            fontSize: `${((editingItem.fontSize ?? 25) / 900) * 100}cqw`,
            lineHeight: TEXT_LINE_HEIGHT,
            color: editingItem.color,
            textAlign: editingItem.align ?? "left",
          }}
          onChange={(event) => setEditing({ ...editing, text: event.target.value })}
          onBlur={() => finishEdit(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              finishEdit(false);
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              finishEdit(true);
            }
          }}
        />
      )}
      {error && (
        <p className={styles.pageError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
