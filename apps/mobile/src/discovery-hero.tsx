import { useI18n } from "@moviemo/i18n/client";
import { formatMonth } from "./language-preference";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { FeedbackButton } from "./press-feedback";
import { Text } from "./typography";
import Ionicons from "@expo/vector-icons/Ionicons";
import { MIN_RATED } from "@moviemo/domain/taste-insights";
import { createThemedStyles, useAppearance } from "./appearance";
import { useArchive } from "./archive";
import { Poster } from "./archive/components";
import { seoulDate } from "./archive/model";
import { buildHeroData } from "./hero-data";
import { InteractiveFigure } from "./figure/interactive-figure";
import { TasteDeck } from "./taste-deck";
import { discoveryStageHeight, tasteDeckLayout, type TasteCardBounds } from "./taste-deck-layout";
import type { useTaste } from "./use-taste";

interface HeroProps {
  availableHeight: number;
  taste: ReturnType<typeof useTaste>;
  active: boolean;
  width: number;
  onDrag: (dragging: boolean) => void;
  onSearch: () => void;
  onDiary: () => void;
  onTaste: (insightId?: string, card?: TasteCardBounds) => void;
  onFigureLayout: (bottom: number) => void;
}

function useSpeech(ratedCount: number, hasCards: boolean) {
  const { t } = useI18n();
  if (hasCards) return { text: t("내 머릿속이 궁금해요?"), action: t("눌러서 취향 보기") };
  if (!ratedCount) return { text: t("기록이 쌓이면\n알려줄게요"), action: t("눌러서 예시 보기") };
  const remaining = MIN_RATED - ratedCount;
  const text = remaining > 0
    ? t("{remaining}편만 더 알려주면 취향을 읽어볼게요", { remaining })
    : t("조금 더 알려주면 취향을 읽어볼게요");
  return { text, action: t("눌러서 내 기록 보기") };
}

export function DiscoveryHero({ taste, active, width, availableHeight, onDrag, onSearch, onDiary, onTaste, onFigureLayout }: HeroProps) {
  const { t, locale } = useI18n();
  const styles = useStyles();
  const { colors, isDark } = useAppearance();
  const { archive, origin, overview } = useArchive();
  const [deckOpen, setDeckOpen] = useState(false);
  const [seenBubble, setSeenBubble] = useState("");
  const month = seoulDate().slice(0, 7);
  const hero = useMemo(
    () => buildHeroData(overview?.hero, archive, taste, month, locale),
    [overview, archive, taste, month, locale],
  );
  const { ratedCount, cards, monthlyCount, monthPosters } = hero;
  const hasCards = cards.length > 0;
  const bubble = useSpeech(ratedCount, hasCards);
  const canRecommend = cards.some(card => card.id === "rank" || card.id === "like");
  const [thought, setThought] = useState<"waiting" | "showing" | "done">("waiting");
  const [bubbleHeight, setBubbleHeight] = useState(0);
  const [stageTop, setStageTop] = useState(126);
  const stageHeight = discoveryStageHeight(availableHeight, stageTop);
  const deckHeight = Math.max(stageHeight, tasteDeckLayout(width).minHeight);
  const showingRecommendation = canRecommend && thought === "showing";
  const placement = width >= 590
    ? { left: width / 2 + 112, top: 191, width: Math.min(188, width / 2 - 124) }
    : { right: 12, top: Math.min(393, stageHeight - 12 - bubbleHeight), width: Math.min(188, width * 0.58) };

  useEffect(() => {
    if (!canRecommend || !active || deckOpen || thought === "done") return;
    const timer = setTimeout(() => {
      setThought(thought === "waiting" ? "showing" : "done");
    }, thought === "waiting" ? 8000 : 10000);
    return () => clearTimeout(timer);
  }, [active, deckOpen, canRecommend, thought]);

  function openRecommendations() {
    setThought("done");
    onTaste();
  }

  function openDeck() {
    setSeenBubble(bubble.text);
    setDeckOpen(true);
  }

  const closeDeck = useCallback(() => setDeckOpen(false), []);

  function recordMovie() {
    setDeckOpen(false);
    onSearch();
  }

  return (
    <View style={styles.hero}>
      <Text style={styles.eyebrow}>{hasCards ? t("{ratedCount}편의 별점으로 분석했어요", { ratedCount }) : t("나의 취향 분석")}</Text>
      <Text style={styles.headline} accessibilityRole="header">
        {locale === "ko" ? (
          <>
            {hasCards ? "내가 몰랐던 내 취향\n" : "기록이 쌓이면,\n"}
            <Text style={styles.accent}>{hasCards ? `${cards.length}가지` : "내 취향"}</Text>
            {hasCards ? "를 찾았어요" : "이 보여요"}
          </>
        ) : (
          <Text style={styles.accent}>
            {hasCards
              ? t("내가 몰랐던 내 취향 {count}가지를 찾았어요", { count: cards.length })
              : t("기록이 쌓이면, 내 취향이 보여요")}
          </Text>
        )}
      </Text>
      <View style={[styles.stage, { height: deckOpen ? deckHeight : stageHeight }]}
        onLayout={({ nativeEvent: { layout } }) => {
          setStageTop(layout.y);
          onFigureLayout(layout.y + layout.height);
        }}>
        {availableHeight > 0 && (
          // 카드가 열리고 닫힐 때도 GLView의 네이티브 부모가 바뀌지 않도록 유지한다.
          <View collapsable={false} style={deckOpen && styles.hiddenFigure} accessibilityElementsHidden={deckOpen}>
            <InteractiveFigure key={width + "/" + stageHeight} width={width} height={stageHeight}
              active={active && !deckOpen} onDrag={onDrag} onHeadTap={openDeck} />
          </View>
        )}
        {!deckOpen && (showingRecommendation || seenBubble !== bubble.text) && (
          <FeedbackButton style={[styles.bubble, placement]} onPress={showingRecommendation ? openRecommendations : openDeck}
            accessibilityRole="button" onLayout={event => setBubbleHeight(event.nativeEvent.layout.height)}>
            <View style={width >= 590 ? styles.sideTail : styles.tail} />
            <Text style={[styles.bubbleText, { color: isDark ? "#e6e7ff" : "#0d0f2e" }]}>
              {showingRecommendation ? t("오늘은 뭐 보지…?") : bubble.text}
            </Text>
            <Text style={styles.bubbleAction}>{showingRecommendation ? t("눌러서 추천받기") : bubble.action}</Text>
          </FeedbackButton>
        )}
        {deckOpen && (
          <>
            <Image
              // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro 정적 이미지
              source={require("../assets/figure.webp")}
              accessible={false}
              blurRadius={5}
              resizeMode={width > deckHeight ? "contain" : "cover"}
              style={{ width, height: deckHeight, opacity: 0.9 }}
            />
            <TasteDeck height={deckHeight} width={width} hero={hero} onClose={closeDeck} onSearch={recordMovie}
              onOpenInsight={onTaste} onDrag={onDrag} />
          </>
        )}
      </View>
      {deckOpen ? (
        <View style={styles.hint}>
          {hasCards && <Text style={styles.hintText}>{t("카드를 누르면 자세히 볼 수 있어요")}</Text>}
        </View>
      ) : (
        <FeedbackButton accessibilityRole="button" onPress={openDeck} style={styles.hint}>
          <Text style={[styles.hintText, styles.underline]}>{t("머리를 콕 눌러도 돼요. 안 아파요")}</Text>
        </FeedbackButton>
      )}
      <FeedbackButton style={styles.primary} onPress={recordMovie} accessibilityRole="button">
        <Ionicons name="add" size={23} color={colors.onAction} />
        <Text style={styles.primaryText}>{t("영화 기록하기")}</Text>
      </FeedbackButton>
      <FeedbackButton style={styles.month} onPress={onDiary} accessibilityRole="button">
        <Text style={styles.monthTitle}>
          {t("{month}의 장면", { month: formatMonth(month, locale) })}{"  "}
          <Text style={styles.monthCount}>{t("{count}회", { count: monthlyCount })}</Text>
        </Text>
        {monthPosters.length > 0 && (
          <View style={styles.posters}>
            {monthPosters.map(movie => <Poster key={movie.id} movie={movie} origin={origin} style={styles.thumbnail} />)}
          </View>
        )}
        <Ionicons name="arrow-forward" size={17} color={colors.secondary} />
      </FeedbackButton>
    </View>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  hero: { paddingTop: 20, paddingBottom: 10 },
  eyebrow: { color: colors.muted, fontWeight: "600", fontSize: 17, marginBottom: 4 },
  headline: { fontSize: 27, lineHeight: 34, fontWeight: "800", letterSpacing: -1, color: colors.text, marginBottom: 14 },
  accent: { color: colors.accent, fontWeight: "800" },
  stage: { borderRadius: 32, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#ebe8fb" },
  hiddenFigure: { position: "absolute", opacity: 0 },
  bubble: {
    position: "absolute", gap: 3, paddingHorizontal: 16, paddingVertical: 13,
    backgroundColor: colors.card, borderRadius: 22, shadowColor: "#282c82", shadowOpacity: 0.28,
    shadowOffset: { width: 0, height: 8 }, shadowRadius: 16, elevation: 5,
  },
  tail: {
    position: "absolute", top: -26, left: 15, borderBottomWidth: 30, borderBottomColor: colors.card,
    borderRightWidth: 22, borderRightColor: "transparent", transform: [{ skewX: "12deg" }],
  },
  sideTail: {
    position: "absolute", top: 16, left: -25, borderRightWidth: 28, borderRightColor: colors.card,
    borderBottomWidth: 18, borderBottomColor: "transparent", borderTopWidth: 6, borderTopColor: "transparent",
  },
  bubbleText: { fontSize: 17, lineHeight: 22, fontWeight: "700" },
  bubbleAction: { fontSize: 16, fontWeight: "600", color: colors.accentText },
  hint: { minHeight: 44, marginTop: 4, alignItems: "center", justifyContent: "center" },
  hintText: { fontSize: 14, fontWeight: "600", color: colors.muted, textAlign: "center" },
  underline: { textDecorationLine: "underline", fontWeight: "600", color: colors.text },
  primary: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 18, gap: 8,
    backgroundColor: colors.action, minHeight: 56, borderRadius: 32,
  },
  primaryText: { fontSize: 19, fontWeight: "700", color: colors.onAction },
  month: { alignItems: "center", justifyContent: "center", flexDirection: "row", flexWrap: "wrap", gap: 10, minHeight: 44, marginTop: 6 },
  monthTitle: { color: colors.secondary, fontSize: 16 },
  monthCount: { fontWeight: "700", color: colors.text },
  posters: { flexDirection: "row", paddingLeft: 4 },
  thumbnail: { width: 22, height: 31, borderWidth: 2, borderColor: colors.background, marginLeft: -4, borderRadius: 4 },
}));
