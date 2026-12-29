"use client";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Crop,
  Film,
  Hand,
  Highlighter,
  ImagePlus,
  Layers,
  Maximize2,
  MousePointer2,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { newId, type FilmLog } from "@/lib/scene-model";
import {
  addJournalItem,
  getJournalItemHeight,
  getJournalStampLogs,
  placeItemOnSpread,
  getSpreadItems,
  type FilmJournal,
  type JournalItem,
  type JournalPage,
  type JournalPaper,
  type JournalCover,
} from "@/lib/journal-model";
import { importJournalPhoto } from "@/lib/journal-assets";
import { journalFontFamily, journalFonts } from "@/lib/journal-fonts";
import { fittedTextHeight } from "@/lib/journal-render";
import { JournalPageView } from "./journal-page";
import { JournalSpread, type JournalTool } from "./journal-spread";
import { JournalCrop } from "./journal-crop";
import { JournalExport } from "./journal-export";
import styles from "./film-journal.module.css";

const narrowQuery = "(max-width: 700px)";
function subscribeNarrow(listener: () => void) {
  const query = window.matchMedia(narrowQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
function NumberField({
  value,
  min,
  max,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [previousValue, setPreviousValue] = useState(value);
  if (previousValue !== value) {
    setPreviousValue(value);
    setDraft(String(value));
  }
  function apply() {
    const next = draft.trim() === "" ? value : Math.max(min, Math.min(max, Number(draft)));
    if (Number.isFinite(next)) {
      setDraft(String(next));
      if (next !== value) {
        onChange(next);
      }
    } else {
      setDraft(String(value));
    }
  }
  return (
    <input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={apply}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
      }}
    />
  );
}
export function JournalStudio({
  book: journal,
  movies,
  logs,
  user,
  storageError,
  onChange,
  onClose,
}: {
  book: FilmJournal;
  movies: ArchiveMovie[];
  logs: FilmLog[];
  user: FilmLog["userId"];
  storageError: boolean;
  onChange: (book: FilmJournal) => boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [spreadStartIndex, setSpreadStartIndex] = useState(0);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [tab, setTab] = useState<"stamps" | "text" | "photos" | "draw" | "share">("stamps");
  const [scope, setScope] = useState("year");
  const [query, setQuery] = useState("");
  const [flip, setFlip] = useState<{ from: number; to: number; direction: number } | null>(null);
  const [opening, setOpening] = useState(true);
  const [isExportingJournal, setExportingJournal] = useState(false);
  const [tool, setTool] = useState<JournalTool>("select");
  const [zoom, setZoom] = useState(100);
  const [fitWidth, setFitWidth] = useState(900);
  const [penColor, setPenColor] = useState("#e84b29");
  const [penSize, setPenSize] = useState(4);
  const [isPhotoCropOpen, setPhotoCropOpen] = useState(false);
  const [isImportingPhotos, setImportingPhotos] = useState(false);
  const [message, setMessage] = useState("");
  const [historySize, setHistorySize] = useState({ past: 0, future: 0 });
  const [isPresenting, setPresenting] = useState(false);
  const [isPlaying, setPlaying] = useState(false);
  const [arePlaybackControlsVisible, setPlaybackControlsVisible] = useState(true);
  const playbackControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const turnRef = useRef<(direction: number) => void>(() => {});
  const canNextRef = useRef(false);
  const undoHistoryRef = useRef<FilmJournal[]>([]);
  const redoHistoryRef = useRef<FilmJournal[]>([]);
  const currentJournalRef = useRef(journal);
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    currentJournalRef.current = journal;
  }, [journal]);
  function refreshHistory() {
    setHistorySize({ past: undoHistoryRef.current.length, future: redoHistoryRef.current.length });
  }
  const narrow = useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(narrowQuery).matches,
    () => false,
  );
  useEffect(() => {
    dialog.current?.showModal();
    const element = dialog.current;
    return () => element?.close();
  }, []);
  useEffect(() => {
    const element = viewport.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(() =>
      setFitWidth(
        narrow
          ? Math.max(200, Math.min(element.clientWidth - 48, (element.clientHeight - 48) * 0.75))
          : Math.max(240, Math.min(element.clientWidth - 64, (element.clientHeight - 64) * 1.5)),
      ),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [narrow]);
  const page = journal.pages[activePageIndex] ?? journal.pages[spreadStartIndex];
  const selectedPage = journal.pages.find((journalPage) =>
    journalPage.items.some((item) => item.id === selectedItemId),
  );
  const selectedJournalItem = selectedPage?.items.find((item) => item.id === selectedItemId);
  const stamps = getJournalStampLogs(
    logs,
    user,
    scope === "year" ? journal.year : undefined,
  ).filter((log) =>
    movies
      .find((movie) => movie.id === log.movieId)
      ?.title.toLowerCase()
      .includes(query.toLowerCase()),
  );
  function commitJournalChange(next: FilmJournal) {
    undoHistoryRef.current = [...undoHistoryRef.current.slice(-29), currentJournalRef.current];
    redoHistoryRef.current = [];
    currentJournalRef.current = next;
    onChange(next);
    refreshHistory();
    setMessage("");
  }
  function undo() {
    const previous = undoHistoryRef.current.pop();
    if (!previous) {
      return;
    }
    redoHistoryRef.current.push(journal);
    setSelectedItemId(null);
    setSpreadStartIndex(0);
    setActivePageIndex(0);
    onChange(previous);
    refreshHistory();
  }
  function redo() {
    const next = redoHistoryRef.current.pop();
    if (!next) {
      return;
    }
    undoHistoryRef.current.push(journal);
    setSelectedItemId(null);
    onChange(next);
    refreshHistory();
  }
  function updateSelectedItem(patch: Partial<JournalItem>) {
    if (!selectedJournalItem || !selectedPage) {
      return;
    }
    const index = journal.pages.findIndex((journalPage) => journalPage.id === selectedPage.id);
    const next = {
      ...selectedJournalItem,
      ...patch,
      x: selectedJournalItem.x + index - spreadStartIndex,
    };
    if (
      patch.width !== undefined &&
      !patch.crop &&
      (selectedJournalItem.kind === "stamp" || selectedJournalItem.kind === "photo")
    ) {
      const ratio = getJournalItemHeight(selectedJournalItem) / selectedJournalItem.width;
      next.width = Math.min(next.width, 0.98 / ratio);
      next.height = next.width * ratio;
    }
    commitJournalChange(placeItemOnSpread(currentJournalRef.current, spreadStartIndex, next));
  }
  function removeItem(id: string) {
    commitJournalChange({
      ...journal,
      pages: journal.pages.map((journalPage) => ({
        ...journalPage,
        items: journalPage.items.filter((item) => item.id !== id),
      })),
    });
    setSelectedItemId(null);
  }
  function placeItemInSpread(item: JournalItem) {
    commitJournalChange(placeItemOnSpread(currentJournalRef.current, spreadStartIndex, item));
    if (tool === "select") {
      setSelectedItemId(item.id);
      setActivePageIndex(spreadStartIndex + (item.x + item.width / 2 >= 1 ? 1 : 0));
    }
  }
  function addItemToActivePage(item: JournalItem) {
    item.z =
      Math.max(
        0,
        ...getSpreadItems(currentJournalRef.current, spreadStartIndex).map((i) => i.z ?? 0),
      ) + 1;
    commitJournalChange(addJournalItem(currentJournalRef.current, page.id, item));
    setSelectedItemId(item.id);
    setTool("select");
  }
  function addStamp(log: FilmLog) {
    addItemToActivePage({
      id: newId(),
      kind: "stamp",
      movieId: log.movieId,
      logId: log.id,
      x: 0.12,
      y: 0.12,
      width: 0.34,
      rotation: 0,
    });
  }
  function addText() {
    addItemToActivePage({
      id: newId(),
      kind: "text",
      text: "기억하고 싶은 장면",
      x: 0.12,
      y: 0.16,
      width: 0.72,
      height: 0.15,
      rotation: 0,
      font: "gowun",
      fontSize: 28,
      color: "#242424",
    });
    setTab("text");
  }
  async function addPhotos(files: File[]) {
    if (!files.length || isImportingPhotos || isExportingJournal) {
      return;
    }
    setImportingPhotos(true);
    setMessage("");
    try {
      const targetId = page.id;
      for (const file of files.slice(0, 12)) {
        const asset = await importJournalPhoto(file);
        const width = Math.min(0.62, (((0.72 * 600) / 450) * asset.width) / asset.height);
        const next = currentJournalRef.current;
        const item: JournalItem = {
          id: newId(),
          kind: "photo",
          assetId: asset.id,
          x: 0.14,
          y: 0.13,
          width,
          height: (width * 0.75 * asset.height) / asset.width,
          rotation: 0,
          z:
            Math.max(
              0,
              ...next.pages.flatMap((journalPage) => journalPage.items.map((i) => i.z ?? 0)),
            ) + 1,
        };
        commitJournalChange(addJournalItem(next, targetId, item));
        setSelectedItemId(item.id);
      }
      setTool("select");
      setTab("photos");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("사진을 가져오지 못했어요."));
    } finally {
      setImportingPhotos(false);
      if (photoInput.current) {
        photoInput.current.value = "";
      }
    }
  }
  const side = Math.min(1, Math.max(0, activePageIndex - spreadStartIndex)) as 0 | 1;
  function turnJournalPage(direction: number) {
    if (narrow) {
      const target = activePageIndex + direction;
      if (target < 0 || target >= journal.pages.length) {
        return;
      }
      setSelectedItemId(null);
      setActivePageIndex(target);
      setSpreadStartIndex(Math.floor(target / 2) * 2);
      return;
    }
    const to = spreadStartIndex + direction * 2;
    if (to < 0 || to >= journal.pages.length || flip) {
      return;
    }
    setSelectedItemId(null);
    setFlip({ from: spreadStartIndex, to, direction });
  }
  const canNext = narrow
    ? activePageIndex + 1 < journal.pages.length
    : spreadStartIndex + 2 < journal.pages.length;
  useEffect(() => {
    turnRef.current = turnJournalPage;
    canNextRef.current = canNext;
  });
  function showPlaybackControls() {
    setPlaybackControlsVisible(true);
    if (playbackControlsTimerRef.current) {
      clearTimeout(playbackControlsTimerRef.current);
    }
    playbackControlsTimerRef.current = setTimeout(() => setPlaybackControlsVisible(false), 2500);
  }
  function startPresentation() {
    setSelectedItemId(null);
    setTool("select");
    setFlip(null);
    setSpreadStartIndex(0);
    setActivePageIndex(0);
    setOpening(true);
    setPlaying(false);
    setPlaybackControlsVisible(true);
    setPresenting(true);
  }
  function stopPresentation() {
    setPlaying(false);
    setPresenting(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void dialog.current?.requestFullscreen?.().catch(() => {});
    }
  }
  useEffect(() => {
    if (!isPresenting) {
      return;
    }
    playbackControlsTimerRef.current = setTimeout(() => setPlaybackControlsVisible(false), 2500);
    const keys = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === " " || event.key === "PageDown") {
        event.preventDefault();
        turnRef.current(1);
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        turnRef.current(-1);
      } else {
        return;
      }
      showPlaybackControls();
    };
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("keydown", keys);
      if (playbackControlsTimerRef.current) {
        clearTimeout(playbackControlsTimerRef.current);
      }
    };
  }, [isPresenting]);
  useEffect(() => {
    if (!isPresenting || !isPlaying) {
      return;
    }
    const id = setInterval(() => {
      if (canNextRef.current) {
        turnRef.current(1);
      } else {
        setPlaying(false);
      }
    }, 3600);
    return () => clearInterval(id);
  }, [isPresenting, isPlaying]);
  function finishTurn() {
    if (flip) {
      setSpreadStartIndex(flip.to);
      setActivePageIndex(flip.to);
      setFlip(null);
    }
  }
  function addPages() {
    commitJournalChange({
      ...journal,
      pages: [
        ...journal.pages,
        ...Array.from({ length: 2 }, (): JournalPage => ({
          id: newId(),
          paper: "ivory",
          items: [],
        })),
      ],
    });
    setSpreadStartIndex(journal.pages.length);
    setActivePageIndex(journal.pages.length);
    setSelectedItemId(null);
  }
  function fillJournalFromViewingLogs() {
    const entries = getJournalStampLogs(logs, user, journal.year).filter((log) =>
      movies.some((movie) => movie.id === log.movieId),
    );
    if (!entries.length) {
      return;
    }
    const pages: JournalPage[] = entries.map((log, index) => ({
      id: newId(),
      paper: index % 2 ? "grid" : "ivory",
      items: [
        {
          id: newId(),
          kind: "text",
          text: log.watchedOn.replaceAll("-", "."),
          x: 0.13,
          y: 0.06,
          width: 0.7,
          height: 0.07,
          rotation: 0,
          font: "gowun",
          fontSize: 21,
          color: "#252522",
        },
        {
          id: newId(),
          kind: "stamp",
          movieId: log.movieId,
          logId: log.id,
          x: 0.2,
          y: 0.16,
          width: 0.43,
          rotation: index % 2 ? 4 : -4,
        },
        {
          id: newId(),
          kind: "text",
          text:
            log.review.length > 100
              ? log.review.slice(0, 100) + "…"
              : log.review || "이 장면을 기억하고 싶어서.",
          x: 0.14,
          y: 0.73,
          width: 0.72,
          height: 0.2,
          rotation: 0,
          font: "gowun",
          fontSize: 16,
          color: "#403b32",
        },
      ],
    }));
    while (pages.length < 2 || pages.length % 2) {
      pages.push({ id: newId(), paper: "ivory", items: [] });
    }
    commitJournalChange({ ...journal, pages });
    setSpreadStartIndex(0);
    setActivePageIndex(0);
  }
  const visibleIndices = flip
    ? flip.direction > 0
      ? [flip.from, flip.to + 1]
      : [flip.to, flip.from + 1]
    : [spreadStartIndex, spreadStartIndex + 1];
  const frontIndex = flip ? (flip.direction > 0 ? flip.from + 1 : flip.from) : 0;
  const backIndex = flip ? (flip.direction > 0 ? flip.to : flip.to + 1) : 0;
  function chooseTool(value: JournalTool) {
    setTool(value);
    if (value === "pen" || value === "marker") {
      setTab("draw");
      setSelectedItemId(null);
    }
  }
  return (
    <dialog
      ref={dialog}
      className={styles.studio}
      data-present={isPresenting}
      data-chrome={isPresenting ? arePlaybackControlsVisible : undefined}
      aria-label={isPresenting ? t("{year}년 영화 다이어리 감상", { year: journal.year }) : t("{year}년 영화 다이어리 꾸미기", { year: journal.year })}
      onCancel={(event) => {
        if (isPresenting) {
          event.preventDefault();
          stopPresentation();
        } else {
          onClose();
        }
      }}
      onPointerMove={isPresenting ? showPlaybackControls : undefined}
      onPointerDown={isPresenting ? showPlaybackControls : undefined}
      onPaste={(event) => {
        const files = [...event.clipboardData.files].filter((file) =>
          file.type.startsWith("image/"),
        );
        if (files.length) {
          event.preventDefault();
          void addPhotos(files);
        }
      }}
    >
      <header className={styles.studioHeader}>
        <div>
          <span>MY FILM JOURNAL / {journal.year}</span>
          <input
            aria-label={t("다이어리 제목")}
            value={journal.title}
            maxLength={36}
            disabled={isExportingJournal}
            onChange={(event) => commitJournalChange({ ...journal, title: event.target.value })}
          />
        </div>
        <span className={styles.saveState} role="status">
          {storageError ? (
            t("저장 공간을 확인해 주세요")
          ) : (
            <>
              <Check size={12} />
              {t("자동 저장됨")}</>
          )}
        </span>
        <button
          className={styles.presentButton}
          disabled={isExportingJournal || isImportingPhotos || !!flip}
          onClick={startPresentation}
        >
          <BookOpen size={15} />
          {t("감상")}
        </button>
        <button
          className={styles.saveButton}
          disabled={isExportingJournal || isImportingPhotos}
          onClick={() =>
            setMessage(
              onChange(currentJournalRef.current)
                ? t("저장했어요. 이 브라우저에서 다시 열 수 있어요.")
                : t("저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요."),
            )
          }
        >
          <Save size={15} />
          {t("저장")}
        </button>
        <button aria-label={t("다이어리 닫기")} onClick={onClose}>
          <X size={21} />
        </button>
      </header>
      <div className={styles.studioBody}>
        <div className={styles.workspace} data-busy={isExportingJournal}>
          <div className={styles.bookTools}>
            <div className={styles.toolModes}>
              {(
                [
                  ["select", MousePointer2, t("선택 도구")],
                  ["hand", Hand, t("화면 이동")],
                  ["pen", Pencil, t("펜")],
                  ["marker", Highlighter, t("형광펜")],
                ] as const
              ).map(([value, Icon, label]) => (
                <button
                  key={value}
                  aria-label={label}
                  title={label}
                  aria-pressed={tool === value}
                  onClick={() => chooseTool(value)}
                >
                  <Icon size={16} />
                </button>
              ))}
            </div>
            <div>
              <button
                aria-label={t("다이어리 실행 취소")}
                disabled={!historySize.past || isExportingJournal}
                onClick={undo}
              >
                <Undo2 size={16} />
              </button>
              <button
                aria-label={t("다이어리 다시 실행")}
                disabled={!historySize.future || isExportingJournal}
                onClick={redo}
              >
                <Redo2 size={16} />
              </button>
              <button onClick={addPages} disabled={isExportingJournal}>
                <Plus size={14} />
                {t("페이지 추가")}
              </button>
            </div>
          </div>
          <div
            ref={viewport}
            className={styles.bookViewport}
            data-tool={tool}
            onPointerDown={(event) => {
              if (tool !== "hand" || event.button !== 0) {
                return;
              }
              const el = event.currentTarget;
              pan.current = {
                x: event.clientX,
                y: event.clientY,
                left: el.scrollLeft,
                top: el.scrollTop,
              };
              el.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (pan.current) {
                event.currentTarget.scrollLeft = pan.current.left - event.clientX + pan.current.x;
                event.currentTarget.scrollTop = pan.current.top - event.clientY + pan.current.y;
              }
            }}
            onPointerUp={() => {
              pan.current = null;
            }}
            onPointerCancel={() => {
              pan.current = null;
            }}
          >
            <div
              className={styles.bookStage}
              style={
                {
                  "--book-width": `${(fitWidth * (isPresenting ? 100 : zoom)) / 100}px`,
                } as CSSProperties
              }
            >
              <div
                className={styles.spread}
                data-opening={opening}
                data-narrow={narrow}
                onClick={
                  isPresenting
                    ? (event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        turnJournalPage(event.clientX < rect.left + rect.width / 2 ? -1 : 1);
                      }
                    : undefined
                }
              >
                {flip ? (
                  visibleIndices.map(
                    (index) =>
                      journal.pages[index] && (
                        <JournalPageView
                          key={index}
                          page={journal.pages[index]}
                          number={index + 1}
                          movies={movies}
                          logs={logs}
                          book={journal}
                        />
                      ),
                  )
                ) : (
                  <JournalSpread
                    key={spreadStartIndex}
                    side={narrow ? side : undefined}
                    book={journal}
                    start={spreadStartIndex}
                    movies={movies}
                    logs={logs}
                    selected={isPresenting ? null : selectedItemId}
                    tool={isPresenting ? "hand" : tool}
                    penColor={penColor}
                    penSize={penSize}
                    locked={isExportingJournal || isPresenting}
                    onPlace={placeItemInSpread}
                    onDelete={removeItem}
                    onEditPhoto={() => setPhotoCropOpen(true)}
                    onSelect={(id, side) => {
                      setActivePageIndex(spreadStartIndex + side);
                      setSelectedItemId(id);
                      const kind = getSpreadItems(journal, spreadStartIndex).find(
                        (item) => item.id === id,
                      )?.kind;
                      if (kind === "text") {
                        setTab("text");
                      }
                      if (kind === "photo") {
                        setTab("photos");
                      }
                    }}
                  />
                )}
                {flip && (
                  <div
                    className={styles.turningLeaf}
                    data-direction={flip.direction}
                    onAnimationEnd={finishTurn}
                  >
                    <div className={styles.leafFront}>
                      <JournalPageView
                        page={journal.pages[frontIndex]}
                        number={frontIndex + 1}
                        movies={movies}
                        logs={logs}
                        book={journal}
                      />
                    </div>
                    <div className={styles.leafBack}>
                      <JournalPageView
                        page={journal.pages[backIndex]}
                        number={backIndex + 1}
                        movies={movies}
                        logs={logs}
                        book={journal}
                      />
                    </div>
                  </div>
                )}
                {opening && (
                  <div
                    className={styles.openingLeaves}
                    aria-hidden="true"
                    onAnimationEnd={(event) => {
                      if ((event.target as HTMLElement).dataset.last) {
                        setOpening(false);
                      }
                    }}
                  >
                    {[0, 1, 2].map((index) => (
                      <div
                        key={index}
                        data-last={index === 2 ? "true" : undefined}
                        style={{ animationDelay: `${index * 90}ms` }}
                      >
                        <small>MOVIEMO</small>
                        <strong>{journal.year}</strong>
                        <span>{journal.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className={styles.stageBottom}>
            <div className={styles.zoomTools}>
              <button
                aria-label={t("다이어리 축소")}
                disabled={zoom <= 50}
                onClick={() => setZoom(Math.max(50, zoom - 25))}
              >
                <ZoomOut size={16} />
              </button>
              <NumberField
                label={t("다이어리 확대 비율")}
                value={zoom}
                min={50}
                max={300}
                onChange={setZoom}
              />
              <span>%</span>
              <button
                aria-label={t("다이어리 확대")}
                disabled={zoom >= 300}
                onClick={() => setZoom(Math.min(300, zoom + 25))}
              >
                <ZoomIn size={16} />
              </button>
              <button
                onClick={() => {
                  setZoom(100);
                  viewport.current?.scrollTo(0, 0);
                }}
              >
                {t("화면 맞춤")}
              </button>
            </div>
            <div className={styles.pageNav}>
              <button
                aria-label={t("이전 다이어리 페이지")}
                disabled={
                  (narrow ? activePageIndex === 0 : spreadStartIndex === 0) ||
                  !!flip ||
                  isExportingJournal
                }
                onClick={() => turnJournalPage(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <span>
                {narrow ? activePageIndex + 1 : `${spreadStartIndex + 1}–${spreadStartIndex + 2}`}
                <small>/ {journal.pages.length}</small>
              </span>
              <button
                aria-label={t("다음 다이어리 페이지")}
                disabled={
                  (narrow
                    ? activePageIndex + 1 >= journal.pages.length
                    : spreadStartIndex + 2 >= journal.pages.length) ||
                  !!flip ||
                  isExportingJournal
                }
                onClick={() => turnJournalPage(1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
          <p className={styles.stageHint}>
            {t("모서리를 잡아 크기 조절 · 글자는 더블클릭 · 두 페이지 사이로 자유롭게 이동 · 확대 후 손 도구로 화면 이동")}</p>
        </div>
        <aside className={styles.editor}>
          <nav className={styles.editorTabs} aria-label={t("다이어리 편집 도구")}>
            {(
              [
                ["stamps", Layers, t("우표")],
                ["text", Type, t("글")],
                ["photos", ImagePlus, t("사진")],
                ["draw", Pencil, t("그림")],
                ["share", Film, t("영상")],
              ] as const
            ).map(([value, Icon, name]) => (
              <button
                key={value}
                aria-pressed={tab === value}
                disabled={isExportingJournal}
                onClick={() => {
                  setTab(value);
                  if (value !== "draw") {
                    setTool("select");
                  }
                }}
              >
                <Icon size={16} />
                {name}
              </button>
            ))}
          </nav>
          <div className={styles.editorContent}>
            {message && (
              <p role="status" className={styles.notice}>
                {message}
              </p>
            )}
            {tab === "share" ? (
              <JournalExport
                key={journal.updatedAt}
                book={journal}
                movies={movies}
                logs={logs}
                onBusy={setExportingJournal}
              />
            ) : (
              <>
                <div className={styles.targetPage}>
                  <span>{t("지금 꾸미는 페이지")}</span>
                  <select
                    aria-label={t("꾸밀 페이지")}
                    value={activePageIndex}
                    onChange={(event) => {
                      const index = Number(event.target.value);
                      setActivePageIndex(index);
                      setSpreadStartIndex(Math.floor(index / 2) * 2);
                      setSelectedItemId(null);
                    }}
                  >
                    {journal.pages.map((page, index) => (
                      <option key={page.id} value={index}>
                        {t("{page}쪽", { page: index + 1 })}
                      </option>
                    ))}
                  </select>
                </div>
                {tab === "stamps" && (
                  <>
                    <label className={styles.field}>
                      {t("우표 가져오기")}<select
                        aria-label={t("우표 기록 범위")}
                        value={scope}
                        onChange={(event) => setScope(event.target.value)}
                      >
                        <option value="year">{t("{year}년에 본 영화", { year: journal.year })}</option>
                        <option value="all">{t("내 모든 관람 기록")}</option>
                      </select>
                    </label>
                    <input
                      className={styles.stampSearch}
                      aria-label={t("다이어리 우표 검색")}
                      placeholder={t("영화 제목으로 찾기")}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                    <div className={styles.stickerTray}>
                      {stamps.map((log) => {
                        const movie = movies.find((movie) => movie.id === log.movieId)!;
                        return (
                          <button
                            key={log.id}
                            onClick={() => addStamp(log)}
                            aria-label={t("{title} 우표 붙이기", { title: movie.title })}
                          >
                            <Image
                              width={100}
                              height={150}
                              sizes="90px"
                              src={movie.poster}
                              alt=""
                            />
                            <strong>{movie.title}</strong>
                            <small>★ {log.rating?.toFixed(1) ?? t("미평가")}</small>
                          </button>
                        );
                      })}
                    </div>
                    {!stamps.length && (
                      <p className={styles.quiet}>{t("이 범위에는 기록한 영화가 없어요.")}</p>
                    )}
                    {journal.pages.every((journalPage) => !journalPage.items.length) && (
                      <button
                        className={styles.lightButton}
                        disabled={!stamps.length}
                        onClick={fillJournalFromViewingLogs}
                      >
                        {t("올해의 기록으로 첫 장 꾸미기")}
                      </button>
                    )}
                  </>
                )}
                {tab === "text" && (
                  <>
                    <button className={styles.darkButton} onClick={addText}>
                      <Plus size={14} />
                      {t("문장 붙이기")}
                    </button>
                    {selectedJournalItem?.kind === "text" ? (
                      <>
                        <label className={styles.field}>
                          {t("문장")}<textarea
                            aria-label={t("다이어리 문장")}
                            maxLength={3000}
                            value={selectedJournalItem.text ?? ""}
                            onChange={(event) => updateSelectedItem({ text: event.target.value })}
                          />
                        </label>
                        <div className={styles.fontControls}>
                          <label>
                            {t("글꼴")}<select
                              aria-label={t("다이어리 글꼴")}
                              value={selectedJournalItem.font ?? "sans"}
                              onChange={(event) =>
                                updateSelectedItem({
                                  font: event.target.value as JournalItem["font"],
                                })
                              }
                            >
                              {journalFonts.map((font) => (
                                <option key={font.id} value={font.id}>
                                  {font.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            {t("크기")}<NumberField
                              label={t("다이어리 글자 크기")}
                              value={selectedJournalItem.fontSize ?? 25}
                              min={8}
                              max={120}
                              onChange={(fontSize) => updateSelectedItem({ fontSize })}
                            />
                          </label>
                        </div>
                        <div
                          className={styles.fontPreview}
                          style={{ fontFamily: journalFontFamily(selectedJournalItem.font) }}
                        >
                          {t("오래 기억하고 싶은 장면.")}
                        </div>
                        <div className={styles.alignTools}>
                          {(
                            [
                              ["left", AlignLeft, t("왼쪽 정렬")],
                              ["center", AlignCenter, t("가운데 정렬")],
                              ["right", AlignRight, t("오른쪽 정렬")],
                            ] as const
                          ).map(([align, Icon, label]) => (
                            <button
                              key={align}
                              aria-label={label}
                              aria-pressed={(selectedJournalItem.align ?? "left") === align}
                              onClick={() => updateSelectedItem({ align })}
                            >
                              <Icon size={17} />
                            </button>
                          ))}
                          <input
                            aria-label={t("글자 색")}
                            type="color"
                            value={selectedJournalItem.color ?? "#242424"}
                            onChange={(event) => updateSelectedItem({ color: event.target.value })}
                          />
                        </div>
                        <button
                          className={styles.lightButton}
                          onClick={() =>
                            updateSelectedItem({ height: fittedTextHeight(selectedJournalItem) })
                          }
                        >
                          {t("글자에 맞춰 상자 높이 조절")}
                        </button>
                      </>
                    ) : (
                      <p className={styles.quiet}>
                        {t("문장을 선택하면 글꼴과 정렬을 바꿀 수 있어요. 페이지에서 더블클릭하면 바로 쓸 수 있어요.")}</p>
                    )}
                  </>
                )}
                {tab === "photos" && (
                  <>
                    <input
                      ref={photoInput}
                      className={styles.fileInput}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      multiple
                      aria-label={t("다이어리에 붙일 사진")}
                      onChange={(event) => void addPhotos([...(event.target.files ?? [])])}
                    />
                    <button
                      className={styles.darkButton}
                      disabled={isImportingPhotos}
                      onClick={() => photoInput.current?.click()}
                    >
                      {isImportingPhotos ? (
                        <LoadingIndicator size="small" label={t("사진 가져오는 중…")} />
                      ) : (
                        <><ImagePlus size={16} />{t("앨범에서 사진 가져오기")}</>
                      )}
                    </button>
                    <p className={styles.quiet}>
                      {t("JPG · PNG · WebP · GIF / 장당 25MB까지")}<br />
                      {t("복사한 사진은 Ctrl+V로 붙여넣을 수도 있어요. 사진은 이 브라우저에 저장돼요.")}
                    </p>
                    {selectedJournalItem?.kind === "photo" && (
                      <button className={styles.lightButton} onClick={() => setPhotoCropOpen(true)}>
                        <Crop size={16} />
                        {t("자르기 · 자유 오리기")}
                      </button>
                    )}
                  </>
                )}
                {tab === "draw" && (
                  <>
                    <span className={styles.panelEyebrow}>MAKE YOUR MARK</span>
                    <h3 className={styles.drawTitle}>{t("여백 위에, 마음대로.")}</h3>
                    <div className={styles.segmented}>
                      <button aria-pressed={tool === "pen"} onClick={() => chooseTool("pen")}>
                        {t("펜")}
                      </button>
                      <button aria-pressed={tool === "marker"} onClick={() => chooseTool("marker")}>
                        {t("형광펜")}
                      </button>
                      <button aria-pressed={tool === "select"} onClick={() => chooseTool("select")}>
                        {t("선택 도구")}</button>
                    </div>
                    <div className={styles.fontControls}>
                      <label>
                        {t("펜 색")}<input
                          type="color"
                          aria-label={t("펜 색")}
                          value={penColor}
                          onChange={(event) => setPenColor(event.target.value)}
                        />
                      </label>
                      <label>
                        {t("굵기")}<NumberField
                          label={t("펜 굵기")}
                          min={1}
                          max={36}
                          value={penSize}
                          onChange={setPenSize}
                        />
                      </label>
                    </div>
                    <div className={styles.penPreview}>
                      <span
                        style={{
                          height: penSize,
                          background: penColor,
                          opacity: tool === "marker" ? 0.32 : 1,
                        }}
                      />
                    </div>
                    <p className={styles.quiet}>
                      {t("마우스나 손가락으로 그려보세요. 그린 선도 선택해서 옮기고, 크기를 바꾸거나 삭제할 수 있어요.")}</p>
                  </>
                )}
                {selectedJournalItem && (
                  <div className={styles.selectionTools}>
                    <span>
                      {t("선택한")}{" "}
                      {selectedJournalItem.kind === "text"
                        ? t("문장")
                        : selectedJournalItem.kind === "photo"
                          ? t("사진")
                          : selectedJournalItem.kind === "drawing"
                            ? t("그림")
                            : t("우표")}
                    </span>
                    <label>
                      {t("너비")}<NumberField
                        label={t("조각 너비")}
                        value={Math.round(selectedJournalItem.width * 100)}
                        min={7}
                        max={190}
                        onChange={(value) => {
                          const ratio = value / 100 / selectedJournalItem.width;
                          updateSelectedItem({
                            width: value / 100,
                            ...(selectedJournalItem.kind === "photo"
                              ? {
                                  height: Math.min(
                                    0.98,
                                    getJournalItemHeight(selectedJournalItem) * ratio,
                                  ),
                                }
                              : {}),
                          });
                        }}
                      />
                      %
                    </label>
                    {selectedJournalItem.kind === "text" && (
                      <label>
                        {t("높이")}<NumberField
                          label={t("문장 상자 높이")}
                          value={Math.round(getJournalItemHeight(selectedJournalItem) * 100)}
                          min={3}
                          max={98}
                          onChange={(value) => updateSelectedItem({ height: value / 100 })}
                        />
                        %
                      </label>
                    )}
                    <div>
                      <button
                        aria-label={t("왼쪽으로 회전")}
                        onClick={() =>
                          updateSelectedItem({ rotation: selectedJournalItem.rotation - 5 })
                        }
                      >
                        <RotateCcw size={14} />
                      </button>
                      <button
                        aria-label={t("오른쪽으로 회전")}
                        onClick={() =>
                          updateSelectedItem({ rotation: selectedJournalItem.rotation + 5 })
                        }
                      >
                        <RotateCw size={14} />
                      </button>
                      <span>{selectedJournalItem.rotation}°</span>
                      <button
                        aria-label={t("맨 앞으로 가져오기")}
                        onClick={() =>
                          updateSelectedItem({
                            z:
                              Math.max(
                                0,
                                ...getSpreadItems(journal, spreadStartIndex).map(
                                  (item) => item.z ?? 0,
                                ),
                              ) + 1,
                          })
                        }
                      >
                        <Layers size={14} />
                      </button>
                      <button
                        aria-label={t("선택한 조각 삭제")}
                        onClick={() => removeItem(selectedJournalItem.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )}
                <details className={styles.pageSettings}>
                  <summary>{t("종이와 표지")}</summary>
                  <label className={styles.field}>
                    {t("종이")}<select
                      aria-label={t("다이어리 종이")}
                      value={page.paper}
                      onChange={(event) =>
                        commitJournalChange({
                          ...journal,
                          pages: journal.pages.map((journalPage) =>
                            journalPage.id === page.id
                              ? { ...journalPage, paper: event.target.value as JournalPaper }
                              : journalPage,
                          ),
                        })
                      }
                    >
                      <option value="ivory">{t("아이보리")}</option>
                      <option value="grid">{t("모눈")}</option>
                      <option value="white">{t("화이트")}</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    {t("표지")}<select
                      aria-label={t("다이어리 표지")}
                      value={journal.cover}
                      onChange={(event) =>
                        commitJournalChange({
                          ...journal,
                          cover: event.target.value as JournalCover,
                        })
                      }
                    >
                      <option value="ink">{t("잉크 블랙")}</option>
                      <option value="orange">{t("씬 오렌지")}</option>
                      <option value="blue">{t("미드나잇 블루")}</option>
                    </select>
                  </label>
                </details>
              </>
            )}
          </div>
        </aside>
      </div>
      {isPresenting && (
        <div className={styles.presentUi} data-visible={arePlaybackControlsVisible}>
          <button
            className={styles.presentExit}
            aria-label={t("감상 모드 나가기")}
            onClick={stopPresentation}
          >
            <X size={20} />
          </button>
          <div className={styles.presentBar} role="toolbar" aria-label={t("감상 컨트롤")}>
            <button
              aria-label={t("이전 다이어리 페이지")}
              disabled={(narrow ? activePageIndex === 0 : spreadStartIndex === 0) || !!flip}
              onClick={() => turnJournalPage(-1)}
            >
              <ChevronLeft size={20} />
            </button>
            <span>
              {narrow ? activePageIndex + 1 : `${spreadStartIndex + 1}–${spreadStartIndex + 2}`}
              <small>/ {journal.pages.length}</small>
            </span>
            <button
              aria-label={t("다음 다이어리 페이지")}
              disabled={!canNext || !!flip}
              onClick={() => turnJournalPage(1)}
            >
              <ChevronRight size={20} />
            </button>
            <button
              aria-label={isPlaying ? t("자동 넘기기 멈춤") : t("자동 넘기기")}
              aria-pressed={isPlaying}
              onClick={() => setPlaying(!isPlaying)}
            >
              {isPlaying ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <button aria-label={t("전체 화면")} onClick={toggleFullscreen}>
              <Maximize2 size={17} />
            </button>
          </div>
        </div>
      )}
      {isPhotoCropOpen && selectedJournalItem?.kind === "photo" && (
        <JournalCrop
          key={selectedJournalItem.id}
          item={selectedJournalItem}
          onApply={updateSelectedItem}
          onClose={() => setPhotoCropOpen(false)}
        />
      )}
    </dialog>
  );
}
