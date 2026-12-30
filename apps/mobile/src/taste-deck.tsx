import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  Animated, PanResponder, ScrollView, StyleSheet, View,
} from "react-native";
import { Text } from "./typography";
import Ionicons from "@expo/vector-icons/Ionicons";
import { MIN_RATED } from "@moviemo/domain/taste-insights";
import { createThemedStyles, useAppearance } from "./appearance";
import type { HeroData } from "./hero-data";
import { FeedbackButton, useMotionEnabled } from "./press-feedback";
import { deckEase, UnfoldingCard, useEntrance, useTasteDismiss } from "./taste-motion";
import { type TasteCardBounds, nearestTasteCard, shouldCloseTasteDeck, tasteDeckLayout } from "./taste-deck-layout";

const glass = {
  light: {
    veil: "linear-gradient(150deg, #eeebfa42, #c7d4fe6b)",
    halo: "radial-gradient(ellipse at 50% 42%, #ffffff28, #ffffff00 65%)",
    surface: "linear-gradient(155deg, #ffffffa6, #edf1ff78)",
    gleam: "radial-gradient(ellipse at 5% 0%, #ffffffa6, #ffffff00 52%)",
    control: { backgroundColor: "#ffffffb8", borderColor: "#ffffffd9" },
    rim: "#ffffffed", topRim: "#ffffff", ink: "#111433", muted: "#45496c", accent: "#ac340e",
    shadow: "0 22px 32px -16px #373c8357, 0 6px 14px -7px #11153130",
  },
  dark: {
    veil: "linear-gradient(150deg, #23223f99, #162545ab)",
    halo: "radial-gradient(ellipse at 50% 42%, #999de038, #999de000 65%)",
    surface: "linear-gradient(155deg, #34395699, #151b38b8)",
    gleam: "radial-gradient(ellipse at 5% 0%, #ffffff24, #ffffff00 52%)",
    control: { backgroundColor: "#161d38b8", borderColor: "#ffffff54" },
    rim: "#ffffff4d", topRim: "#ffffff99", ink: "#f6f6ff", muted: "#e3e5fc", accent: "#ff9a73",
    shadow: "0 22px 32px -16px #0c113d85, 0 6px 14px -7px #11153130",
  },
};

interface DeckProps {
  height: number;
  width: number;
  hero: HeroData;
  onClose: () => void;
  onSearch: () => void;
  onOpenInsight: (insightId: string, card?: TasteCardBounds) => void;
  onDrag: (dragging: boolean) => void;
}

export function TasteDeck({ height, width, hero, onClose, onSearch, onOpenInsight, onDrag }: DeckProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors, isDark } = useAppearance();
  const palette = isDark ? glass.dark : glass.light;
  const reduceMotion = !useMotionEnabled();
  const background = useEntrance(140);
  const rail = useEntrance(420, 0, deckEase);
  const { exit, dismiss, closing } = useTasteDismiss(onClose, 160);
  const inputRange = [0, 0.72, 1];
  const translateY = Animated.add(
    rail.interpolate({ inputRange, outputRange: [height * 0.32, -7, 0] }),
    Animated.multiply(exit, 52),
  );
  const scale = rail.interpolate({ inputRange, outputRange: [0.88, 1.01, 1] });
  const opacity = Animated.multiply(background, Animated.subtract(1, exit));
  return (
    <Animated.View style={[styles.deck, { backgroundImage: palette.veil, opacity }]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: palette.halo }]} />
      <Animated.View style={[styles.deckContent, { transform: [{ translateY }, { scale }] }]}>
        {hero.cards.length ? (
          <Carousel
            key={width}
            width={width}
            cards={hero.cards}
            onOpen={(id, card) => {
              if (!closing.current) onOpenInsight(id, card);
            }}
            onClose={dismiss}
            onDrag={onDrag}
            reduceMotion={reduceMotion}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.preview} showsVerticalScrollIndicator={false} nestedScrollEnabled>
            <TastePreview hero={hero} onSearch={onSearch} />
          </ScrollView>
        )}
      </Animated.View>
      <FeedbackButton
        style={[styles.control, palette.control, styles.close]}
        accessibilityRole="button"
        accessibilityLabel={t("취향 카드 닫기")}
        onPress={dismiss}
      >
        <Ionicons name="close" color={colors.text} size={18} />
        <Text style={styles.closeLabel}>{t("닫기")}</Text>
      </FeedbackButton>
    </Animated.View>
  );
}

function TastePreview({ hero: { ratedFilms, ratedCount }, onSearch }: Pick<DeckProps, "hero" | "onSearch">) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors } = useAppearance();
  const remaining = MIN_RATED - ratedCount;
  const showSample = ratedCount === 0;
  let hint = t("더 많은 영화에 별점을 남기면 취향을 발견할 수 있어요.");
  if (showSample) hint = t("영화 {remaining}편에 별점을 남기면 내 취향을 분석해요.", { remaining });
  else if (remaining > 0) hint = t("영화 {remaining}편만 더 평가하면 내 취향을 분석해요.", { remaining });

  return (
    <View style={styles.sample}>
      <Text style={styles.label}>{showSample ? t("취향 카드 예시") : t("내 기록")}</Text>
      <Text style={styles.title}>{showSample ? t("SF 영화에 별점을\n더 후하게 줬어요") : t("지금까지\n{ratedCount}편을 평가했어요", { ratedCount })}</Text>
      {showSample ? (
        <View style={styles.ratings}>
          <View><Text style={styles.muted}>{t("SF 평균")}</Text><Text style={[styles.score, styles.accent]}>★ 4.7</Text></View>
          <View><Text style={styles.muted}>{t("전체 평균")}</Text><Text style={styles.score}>★ 4.1</Text></View>
        </View>
      ) : ratedFilms.map(movie => (
        <View key={movie.id} style={styles.film}>
          <View style={styles.filmName}>
            <Text numberOfLines={1} style={styles.label}>{movie.title}</Text>
            <Text numberOfLines={1} style={styles.muted}>{movie.genres.slice(0, 2).map(genre => t(genre)).join(" · ")}</Text>
          </View>
          <Text style={[styles.label, styles.accent]}>★ {movie.rating.toFixed(1)}</Text>
        </View>
      ))}
      <Text style={styles.hint}>{hint}</Text>
      <FeedbackButton accessibilityRole="button" onPress={onSearch} style={styles.record}>
        <Text style={styles.recordLabel}>{t("영화에 별점 남기기")}</Text>
        <Ionicons name="arrow-forward" color={colors.onAction} size={18} />
      </FeedbackButton>
    </View>
  );
}

interface CarouselProps extends Pick<DeckProps, "onClose" | "onDrag" | "width"> {
  cards: HeroData["cards"];
  onOpen: DeckProps["onOpenInsight"];
  reduceMotion: boolean;
}

function cardMotion(offset: Animated.Value, center: number, edge: number) {
  const inputRange = [center - edge, center, center + edge];
  const range = { inputRange, extrapolate: "clamp" as const };
  return {
    transform: [
      { perspective: 800 },
      { translateY: offset.interpolate({ ...range, outputRange: [0, -5, 0] }) },
      { rotateY: offset.interpolate({ ...range, outputRange: ["10deg", "0deg", "-10deg"] }) },
      { scale: offset.interpolate({ ...range, outputRange: [0.94, 1, 0.94] }) },
    ],
  };
}

function Carousel({ cards, width, onOpen, onClose, onDrag, reduceMotion }: CarouselProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const { colors, isDark } = useAppearance();
  const palette = isDark ? glass.dark : glass.light;
  const scroll = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const arrows = useEntrance(180, 120);
  const position = useRef(0);
  const [offset] = useState(() => new Animated.Value(0));
  const layout = tasteDeckLayout(width);
  const { cardWidth, cardHeight, gap, step, inset, padding, titleSize } = layout;
  const transforms = useMemo(
    () => cards.map((_, index) => cardMotion(offset, index * step, (width + cardWidth) / 2)),
    [cards, offset, step, width, cardWidth],
  );
  const onScroll = useMemo(() => Animated.event(
    [{ nativeEvent: { contentOffset: { x: offset } } }], { useNativeDriver: true },
  ), [offset]);

  // 가로 스크롤은 운영체제에 맡기고 뚜렷하게 아래로 끈 경우만 닫는다.
  const dismiss = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) =>
      gesture.numberActiveTouches === 1 && gesture.dy > 10 && gesture.dy > Math.abs(gesture.dx) * 1.5,
    onPanResponderGrant: () => onDrag(true),
    onPanResponderRelease: (_, gesture) => {
      onDrag(false);
      if (shouldCloseTasteDeck(gesture.dx, gesture.dy)) onClose();
    },
    onPanResponderTerminate: () => onDrag(false),
  }), [onClose, onDrag]);
  useEffect(() => () => onDrag(false), [onDrag]);

  function move(direction: number) {
    const current = Math.min(position.current, cards.length - 1);
    const next = (current + direction + cards.length) % cards.length;
    scroll.current?.scrollTo({ x: next * step, animated: !reduceMotion });
    position.current = next;
  }

  return (
    <>
      <View {...dismiss.panHandlers}>
        <Animated.ScrollView
          ref={scroll}
          horizontal
          accessibilityLabel={t("취향 카드 목록")}
          style={{ height: layout.railHeight }}
          contentContainerStyle={{ gap, paddingHorizontal: inset, paddingTop: layout.railTop, paddingBottom: layout.railBottom }}
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={step}
          directionalLockEnabled
          onScroll={onScroll}
          scrollEventThrottle={16}
          onScrollEndDrag={event => {
            const target = event.nativeEvent.targetContentOffset ?? event.nativeEvent.contentOffset;
            position.current = nearestTasteCard(target.x, step, cards.length);
          }}
          onMomentumScrollEnd={event => {
            position.current = nearestTasteCard(event.nativeEvent.contentOffset.x, step, cards.length);
          }}
        >
          {cards.map((card, index) => (
            <Animated.View
              key={card.id}
              style={[
                { width: cardWidth, height: cardHeight, borderRadius: 22, boxShadow: palette.shadow },
                !reduceMotion && transforms[index],
              ]}
            >
              <UnfoldingCard index={index}>
                <FeedbackButton
                  style={[
                    styles.card, { padding, borderColor: palette.rim, borderTopColor: palette.topRim, backgroundImage: palette.surface },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={[t("{total}장 중 {position}번째", { total: cards.length, position: index + 1 }), card.label, card.title, ...card.lines].join(", ")}
                  accessibilityHint={t("자세히 보기")}
                  onPress={event => {
                    if (reduceMotion || typeof event.currentTarget === "number") {
                      onOpen(card.id);
                      return;
                    }
                    event.currentTarget.measureInWindow((x, y, width, height) => {
                      onOpen(card.id, { x, y, width, height });
                    });
                  }}
                >
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: palette.gleam }]} />
                  <View pointerEvents="none" style={styles.reflection} />
                  <Text style={[styles.cardLabel, { color: palette.muted }]} numberOfLines={2} maxFontSizeMultiplier={1.15}>
                    {card.label}
                  </Text>
                  <Text
                    style={[styles.cardTitle, {
                      color: palette.ink, fontSize: titleSize, lineHeight: titleSize * 1.12, letterSpacing: -titleSize * 0.04,
                    }]}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1.15}
                  >
                    {card.title}
                  </Text>
                  <View style={styles.lines}>
                    {card.lines.map((line, lineIndex) => (
                      <View key={lineIndex} style={styles.line}>
                        <View style={[styles.dot, { backgroundColor: palette.accent }]} />
                        <Text
                          numberOfLines={1}
                          maxFontSizeMultiplier={1.15}
                          style={[styles.stat, lineIndex === 0 ? { color: palette.accent, fontWeight: "600" } : { color: palette.muted }]}
                        >
                          {line}
                        </Text>
                      </View>
                    ))}
                  </View>
                </FeedbackButton>
              </UnfoldingCard>
            </Animated.View>
          ))}
        </Animated.ScrollView>
      </View>
      {cards.length > 1 && (
        <Animated.View style={[styles.navigation, { opacity: arrows }]}>
          {[-1, 1].map(direction => (
            <FeedbackButton
              key={direction}
              accessibilityRole="button"
              accessibilityLabel={direction < 0 ? t("이전 취향 카드") : t("다음 취향 카드")}
              style={[styles.control, palette.control, styles.arrow]}
              onPress={() => move(direction)}
            >
              <Ionicons name={direction < 0 ? "chevron-back" : "chevron-forward"} color={colors.text} size={20} />
            </FeedbackButton>
          ))}
        </Animated.View>
      )}
    </>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  deck: { ...StyleSheet.absoluteFill },
  deckContent: { flex: 1, justifyContent: "center" },
  control: {
    alignItems: "center", justifyContent: "center", minHeight: 44, borderRadius: 24,
    borderWidth: 1, boxShadow: "inset 0 1px 0 #ffffff38, 0 6px 16px -5px #1016314d",
  },
  close: {
    position: "absolute", top: 12, right: 12, flexDirection: "row", gap: 6, paddingHorizontal: 16,
  },
  closeLabel: { color: colors.text, fontWeight: "700", fontSize: 14 },
  preview: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 16, paddingTop: 64 },
  sample: { width: "100%", maxWidth: 340, padding: 20, borderRadius: 24, backgroundColor: colors.card },
  label: { color: colors.text, fontWeight: "700", fontSize: 15 },
  title: { color: colors.text, fontWeight: "800", fontSize: 22, letterSpacing: -0.9, marginTop: 10, marginBottom: 18 },
  ratings: { flexDirection: "row", gap: 26, flexWrap: "wrap" },
  muted: { color: colors.muted, fontSize: 14 },
  score: { color: colors.text, fontSize: 21, fontWeight: "800", marginTop: 3 },
  accent: { color: colors.accentText },
  film: { flexDirection: "row", gap: 12, alignItems: "center", minHeight: 52, borderBottomWidth: 1, borderColor: colors.border },
  filmName: { flex: 1 },
  hint: { marginTop: 18, marginBottom: 12, fontSize: 15, lineHeight: 22, color: colors.secondary },
  record: { borderRadius: 24, backgroundColor: colors.action, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44 },
  recordLabel: { fontSize: 16, fontWeight: "700", color: colors.onAction },
  card: {
    flex: 1, overflow: "hidden", borderWidth: 1, borderRadius: 22,
    boxShadow: "inset 0 1px 1px #ffffff29, inset 0 -1px 1px #ffffff14",
  },
  reflection: {
    ...StyleSheet.absoluteFill,
    backgroundImage: "linear-gradient(130deg, #ffffff00 28%, #ffffff0a 42%, #ffffff00 43%)",
  },
  cardLabel: { fontSize: 14, fontWeight: "600", lineHeight: 18 },
  cardTitle: { marginTop: 8, fontWeight: "500", flexShrink: 1 },
  lines: { marginTop: "auto", gap: 4 },
  line: { flexDirection: "row", gap: 9, alignItems: "center" },
  dot: { width: 5, height: 5, borderRadius: 3 },
  stat: { flex: 1, fontSize: 14, lineHeight: 18 },
  navigation: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  arrow: { width: 44 },
}));
