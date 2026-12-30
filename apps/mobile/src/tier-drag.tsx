import { useI18n } from "@moviemo/i18n/client";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  Animated, AppState, Keyboard, Pressable, ScrollView, StyleSheet, View,
  type GestureResponderEvent, type LayoutRectangle, type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { Text } from "./typography";
import type { TierListRank } from "@moviemo/types";
import { createThemedStyles } from "./appearance";
import { Poster } from "./archive/components";
import type { BoardEntry } from "./list-model";
import {
  captionHeight, findTierTarget, groupTierRows, holdDurationMs, labelWidth, movementThreshold,
  moveTierEntry, rankColors, tierPreviewSlots, tierScrollStep, tileGap, tileWidth, type TierTarget,
} from "./tier-drag-model";

interface Gesture {
  entry: BoardEntry;
  sourceHeight?: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  boardLeft: number;
  boardTop: number;
  viewportTop: number;
  viewportHeight: number;
  timer?: ReturnType<typeof setTimeout>;
  frame?: number;
  active: boolean;
  moved: boolean;
  target: TierTarget | null;
}

interface TierDragOptions {
  enabled: boolean;
  items: BoardEntry[];
  ranks: TierListRank[];
  onChange: (items: BoardEntry[]) => void;
  onSelect: (movieId: string) => void;
}

export function useTierDrag({ enabled, items, ranks, onChange, onSelect }: TierDragOptions) {
  const rows = useMemo(() => groupTierRows(ranks, items), [ranks, items]);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const board = useRef<ComponentRef<typeof View>>(null);
  const rowFrames = useRef(new Map<string | null, LayoutRectangle>());
  const gesture = useRef<Gesture | null>(null);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  const [pointer] = useState(() => new Animated.ValueXY());
  const [preview, setPreview] = useState<Pick<Gesture, "entry" | "target" | "sourceHeight">>();

  const cancel = useCallback(() => {
    const current = gesture.current;
    if (!current) return;
    clearTimeout(current.timer);
    if (current.frame !== undefined) cancelAnimationFrame(current.frame);
    gesture.current = null;
    if (current.active) setPreview(undefined);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") cancel();
    });
    return () => {
      subscription.remove();
      cancel();
    };
  }, [enabled, rows, cancel]);

  function locate(current: Gesture) {
    // pageX/Y는 화면 좌표다. 스크롤된 거리만큼 더해 보드 안의 좌표로 되돌린다.
    const x = current.x - current.boardLeft;
    const y = current.y - current.boardTop + scrollY.current;
    pointer.setValue({ x: x - tileWidth / 2, y: y - tileWidth / 2 });
    if (current.y < current.viewportTop || current.y >= current.viewportTop + current.viewportHeight) return null;
    return findTierTarget(rows, rowFrames.current, x, y, current);
  }

  function refreshPreview(current: Gesture) {
    const target = locate(current);
    if (current.target?.rankId !== target?.rankId || current.target?.slot !== target?.slot) {
      current.target = target;
      setPreview({ entry: current.entry, target, sourceHeight: current.sourceHeight });
    }
  }

  function autoScroll(current: Gesture) {
    if (gesture.current !== current) return;
    const step = tierScrollStep(current.y - current.viewportTop, current.viewportHeight);
    if (step && current.moved) {
      const maximum = Math.max(0, contentHeight.current - current.viewportHeight);
      const nextY = Math.max(0, Math.min(maximum, scrollY.current + step));
      if (nextY !== scrollY.current) scroll.current?.scrollTo({ y: nextY, animated: false });
    }
    current.frame = requestAnimationFrame(() => autoScroll(current));
  }

  function begin(event: GestureResponderEvent, entry: BoardEntry) {
    const { pageX, pageY, touches } = event.nativeEvent;
    if (!enabled || touches.length !== 1) return;
    const current: Gesture = {
      entry, startX: pageX, startY: pageY, x: pageX, y: pageY, active: false, moved: false, target: null,
      boardLeft: NaN, boardTop: NaN, viewportTop: NaN, viewportHeight: 0,
    };
    gesture.current = current;
    board.current?.measure((_x, _y, _width, _height, left, top) => {
      current.boardLeft = left;
      current.boardTop = top + scrollY.current;
    });
    scroll.current?.measure((_x, _y, _width, height, _left, top) => {
      current.viewportTop = top;
      current.viewportHeight = height;
    });
    current.timer = setTimeout(() => {
      if (gesture.current !== current || !Number.isFinite(current.boardTop) || !current.viewportHeight) return;
      Keyboard.dismiss();
      current.active = true;
      current.sourceHeight = rowFrames.current.get(entry.rankId)?.height;
      current.target = locate(current);
      setPreview({ entry, target: current.target, sourceHeight: current.sourceHeight });
      autoScroll(current);
    }, holdDurationMs);
  }

  function move(event: GestureResponderEvent) {
    const current = gesture.current;
    if (!current) return;
    const { pageX, pageY, touches } = event.nativeEvent;
    if (touches.length !== 1) return cancel();
    current.x = pageX;
    current.y = pageY;
    if (Math.hypot(pageX - current.startX, pageY - current.startY) > movementThreshold) current.moved = true;
    if (!current.active && current.moved) return cancel();
    if (current.active) refreshPreview(current);
  }

  function release(event: GestureResponderEvent) {
    const current = gesture.current;
    if (!current) return;
    cancel();
    if (!enabled) return;
    current.x = event.nativeEvent.pageX;
    current.y = event.nativeEvent.pageY;
    const moved = current.moved || Math.hypot(current.x - current.startX, current.y - current.startY) > movementThreshold;
    if (!current.active) {
      if (!moved) onSelect(current.entry.movie.id);
      return;
    }
    if (!moved) return;
    // 마지막 이동 이후에도 자동 스크롤됐을 수 있으므로 놓은 곳에서 새로 판정한다.
    const next = moveTierEntry(items, current.entry, locate(current));
    if (next !== items) onChange(next);
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.current = event.nativeEvent.contentOffset.y;
    const current = gesture.current;
    if (current?.active) refreshPreview(current);
  }

  const scrollProps = {
    ref: scroll, scrollEnabled: !preview, scrollEventThrottle: 16, removeClippedSubviews: false,
    onScroll, onContentSizeChange: (_width: number, height: number) => { contentHeight.current = height; },
  };
  const responder = (entry: BoardEntry) => ({
    onStartShouldSetResponder: () => true,
    onResponderGrant: (event: GestureResponderEvent) => begin(event, entry),
    onResponderMove: move,
    onResponderRelease: release,
    onResponderTerminationRequest: () => !gesture.current?.active,
    onResponderTerminate: cancel,
    onTouchStart: (event: GestureResponderEvent) => { if (event.nativeEvent.touches.length > 1) cancel(); },
    onTouchCancel: cancel,
    onAccessibilityTap: () => onSelect(entry.movie.id),
    accessibilityActions: [{ name: "activate" }],
    onAccessibilityAction: () => onSelect(entry.movie.id),
  });
  function recordRowLayout(rankId: string | null, layout: LayoutRectangle) {
    rowFrames.current.set(rankId, layout);
  }

  return { scrollProps, board, rows, recordRowLayout, pointer, preview, enabled, responder };
}

interface TierBoardProps {
  origin: string;
  drag: ReturnType<typeof useTierDrag>;
  onDetails: (movieId: string) => void;
  disabled: boolean;
}

export function TierBoard({ origin, drag, onDetails, disabled }: TierBoardProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { board, rows, preview, recordRowLayout, pointer, enabled, responder } = drag;
  return (
    <View ref={board} collapsable={false}>
      <View style={styles.board}>
        {rows.map((row, rowIndex) => {
          const { rankId, entries } = row;
          const rankName = rankId === null ? t("미분류") : row.name;
          const target = preview?.target?.rankId === rankId ? preview.target : null;
          const source = preview?.target && preview.entry.rankId === rankId;
          const color = rankId === null ? "#f1f1f3" : rankColors[rowIndex % rankColors.length];
          return (
            <View key={rankId ?? "unranked"}
              style={[styles.row, target && styles.target, source && { minHeight: preview.sourceHeight }]}
              onLayout={event => recordRowLayout(rankId, event.nativeEvent.layout)}>
              <View style={[styles.rank, { backgroundColor: color }]}>
                <Text style={styles.rankName} numberOfLines={3} adjustsFontSizeToFit>{rankName || "—"}</Text>
              </View>
              {!target && (!entries.length || (source && entries.length === 1)) && (
                <Text style={styles.empty}>{t("비어 있어요")}</Text>
              )}
              {tierPreviewSlots(row, target).map((entry, index) => {
                if (!entry) return (
                  <View key="drop-slot" pointerEvents="none" style={[styles.tile, styles.dropSlot]}>
                    <Text style={styles.highlight}>{t("놓기")}</Text>
                  </View>
                );
                const { movie } = entry;
                const tile = (
                  <View pointerEvents="none" style={[styles.tile, preview?.entry === entry && styles.source]}>
                    <Poster movie={movie} origin={origin} style={styles.poster} />
                    <Text numberOfLines={2} style={styles.name}>{movie.title}</Text>
                  </View>
                );
                if (!enabled) return (
                  <Pressable key={movie.id} disabled={disabled} accessibilityRole="button"
                    accessibilityLabel={movie.title} onPress={() => onDetails(movie.id)}>{tile}</Pressable>
                );
                return (
                  <View key={movie.id} accessible accessibilityRole="button" accessibilityLabel={movie.title}
                    style={source && preview.entry === entry ? styles.dragSource : undefined}
                    accessibilityHint={t("{name} {position}번째, 누르면 등급과 순서를 바꿀 수 있어요.", { name: rankName, position: index + 1 })}
                    {...responder(entry)}>
                    {tile}
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>
      {preview && (
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.ghost, !preview.target && styles.source, { transform: pointer.getTranslateTransform() }]}>
          <Poster movie={preview.entry.movie} origin={origin} style={styles.poster} />
        </Animated.View>
      )}
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  board: { overflow: "hidden", borderRadius: 14, backgroundColor: colors.subtle },
  row: {
    flexDirection: "row", flexWrap: "wrap", minHeight: 56, gap: tileGap,
    padding: tileGap, paddingLeft: labelWidth + tileGap, borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, alignContent: "flex-start",
  },
  rank: {
    position: "absolute", left: 0, top: 0, bottom: 0, width: labelWidth, padding: 4,
    alignItems: "center", justifyContent: "center",
  },
  rankName: { fontSize: 14, lineHeight: 16, fontWeight: "800", textAlign: "center", color: "#292929" },
  target: { backgroundColor: colors.tint },
  tile: { width: tileWidth, height: tileWidth + captionHeight, backgroundColor: colors.card, borderRadius: 6, overflow: "hidden", justifyContent: "center" },
  poster: { width: tileWidth, aspectRatio: 1, borderRadius: 6 },
  name: { fontSize: 12, fontWeight: "600", lineHeight: 14, color: colors.text, paddingHorizontal: 3, textAlign: "center", marginVertical: "auto" },
  empty: { paddingHorizontal: 6, lineHeight: 42, color: colors.muted, fontSize: 12 },
  highlight: { color: colors.accentText, fontWeight: "700" },
  dragSource: { position: "absolute", opacity: 0 },
  dropSlot: { alignItems: "center", borderWidth: 2, borderStyle: "dashed", borderColor: colors.accent },
  source: { opacity: 0.3 },
  ghost: { position: "absolute", left: 0, top: 0, borderRadius: 6, boxShadow: "0 9px 18px #0005", elevation: 12 },
}));
