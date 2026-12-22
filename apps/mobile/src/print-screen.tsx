import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo, Alert, Animated, Keyboard, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { themes } from "@moviemo/domain";
import { useAuth } from "./auth";
import { useArchive } from "./archive";
import { Action, Chip, Empty, LoadNotice, Poster, accent, uiStyles } from "./archive/components";
import { printItems, printPage, type Edition, type PrintItem, type PrintTheme } from "./print-items";
import { shareImage } from "./share-image";

const defaultTitle = "MY SCENE COLLECTION";
const criteria = [{ key: "overall", label: "전체 별점" } as const, ...themes];

interface ReceiptProps {
  sheet: ReturnType<typeof printPage>;
  title: string;
  edition: Edition;
  theme: PrintTheme;
  total: number;
  turnPage: (page: number) => void;
}

function FilmRow({ item, rank, onReady }: {
  item: PrintItem;
  rank: string;
  onReady: (movieId: string) => void;
}) {
  const { origin } = useArchive();
  const { movie, score, watchedOn } = item;
  const ready = useCallback(() => onReady(movie.id), [movie.id, onReady]);
  return (
    <View style={styles.film}>
      <Text style={[styles.rank, rank === "S" && styles.highlight]}>{rank}</Text>
      <Poster movie={movie} origin={origin} style={styles.poster} onReady={ready} />
      <View style={styles.details}>
        <Text style={styles.filmTitle} numberOfLines={2}>{movie.title}</Text>
        <Text style={styles.detail} numberOfLines={1}>
          {movie.year ?? "개봉일 미정"} · {movie.director || movie.genres.join(" / ")}
        </Text>
        <Text style={styles.detail}>{watchedOn || "관람일 미정"}</Text>
      </View>
      <Text style={styles.score}>{score?.toFixed(1) ?? "—"}</Text>
    </View>
  );
}

function Receipt({ sheet, title, edition, theme, total, turnPage }: ReceiptProps) {
  const paper = useRef<ComponentRef<typeof View>>(null);
  const [slide] = useState(() => new Animated.Value(0));
  const [printing, setPrinting] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [loaded, setLoaded] = useState(() => new Set<string>());
  const ready = !printing && sheet.rows.every(item => loaded.has(item.movie.id));
  const category = edition === "tier" ? "TIER EDITION" : criteria.find(item => item.key === theme)?.label;
  const markReady = useCallback((movieId: string) => {
    setLoaded(previous => previous.has(movieId) ? previous : new Set(previous).add(movieId));
  }, []);

  useEffect(() => {
    let active = true;
    async function feedPaper() {
      const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled().catch(() => true);
      if (!active) return;
      Animated.timing(slide, {
        toValue: 1,
        duration: reduceMotion ? 0 : 700,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (active && finished) setPrinting(false);
      });
    }
    void feedPaper();
    return () => {
      active = false;
      slide.stopAnimation();
    };
  }, [slide]);

  async function share() {
    if (!ready || sharing) return;
    setSharing(true);
    try {
      await shareImage(paper);
    } catch {
      Alert.alert("이미지를 공유하지 못했어요", "포스터가 모두 보이면 다시 시도해 주세요.");
    } finally {
      setSharing(false);
    }
  }

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [-130, 0] });
  return (
    <>
      <View style={styles.tray}>
        <View style={styles.printer}>
          <View style={uiStyles.between}>
            <Text style={styles.wordmark}>Moviemo.</Text>
            <Text style={styles.indicator}>{ready ? "●  PRINT COMPLETE" : "●  PRINTING"}</Text>
          </View>
          <View style={styles.slot} />
        </View>
        <View style={styles.window}>
          <Animated.View style={{ transform: [{ translateY }], opacity: slide }}>
            <View ref={paper} collapsable={false} style={styles.paper}>
              <Text style={styles.caption}>MOVIEMO   /   PERSONAL FILM ARCHIVE</Text>
              <Text style={styles.printTitle}>{title.trim() || defaultTitle}</Text>
              <View style={uiStyles.between}>
                <Text style={styles.meta}>{category}　/　{total} FILMS</Text>
                <Text style={styles.meta}>{sheet.page} / {sheet.count}</Text>
              </View>
              {sheet.rows.map((item, index) => (
                <FilmRow
                  key={item.movie.id}
                  item={item}
                  rank={edition === "tier" ? item.tier : String(sheet.offset + index + 1).padStart(2, "0")}
                  onReady={markReady}
                />
              ))}
              <View style={styles.footer}>
                <Text style={styles.caption}>COLLECT SCENES.{"\n"}KEEP YOUR POINT OF VIEW.</Text>
                <View style={styles.barcode}>
                  {Array.from({ length: 27 }, (_, index) => (
                    <View key={index} style={[styles.bar, { width: index % 3 === 0 ? 3 : 1 }]} />
                  ))}
                </View>
              </View>
            </View>
          </Animated.View>
        </View>
      </View>
      {sheet.count > 1 && (
        <View style={uiStyles.between}>
          <Action label="이전 장" secondary disabled={sheet.page === 1 || sharing} onPress={() => turnPage(sheet.page - 1)} />
          <Text style={uiStyles.muted}>{sheet.page} / {sheet.count}</Text>
          <Action label="다음 장" secondary disabled={sheet.page === sheet.count || sharing} onPress={() => turnPage(sheet.page + 1)} />
        </View>
      )}
      <Text style={uiStyles.muted} accessibilityLiveRegion="polite">
        {ready ? "출력 완료. 이 장에 담긴 영화만 PNG로 공유돼요." : "포스터를 불러와 한 장에 담고 있어요."}
      </Text>
      <Action label={sharing ? "이미지 만드는 중…" : "이 장을 이미지로 공유"} disabled={!ready || sharing} onPress={share} />
    </>
  );
}

export function PrintScreen() {
  const { session, openLogin } = useAuth();
  const { archive, ready, loading, refresh, error } = useArchive();
  const [edition, setEdition] = useState<Edition>("rating");
  const [theme, setTheme] = useState<PrintTheme>("overall");
  const [title, setTitle] = useState(defaultTitle);
  const [page, setPage] = useState(1);
  const [printNumber, setPrintNumber] = useState(0);
  const items = useMemo(() => printItems(archive, edition, theme), [archive, edition, theme]);
  const sheet = printPage(items, page);

  function chooseEdition(next: Edition) {
    setEdition(next);
    if (next === "tier") setTheme("overall");
    setPage(1);
    setPrintNumber(0);
  }

  function chooseTheme(next: PrintTheme) {
    setTheme(next);
    setPage(1);
    setPrintNumber(0);
  }

  function print() {
    Keyboard.dismiss();
    setPrintNumber(value => value + 1);
  }

  return (
    <ScrollView style={uiStyles.page} contentContainerStyle={uiStyles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.caption}>MOVIEMO PRESS   /   MODEL 001</Text>
      <Text style={uiStyles.title}>취향을 한 장에.</Text>
      <LoadNotice loading={loading} error={error} refresh={refresh} />
      {!session && !loading && (
        <>
          <Empty>로그인하고 나만의 관람 기록을 인쇄해 보세요.</Empty>
          <Action label="로그인" onPress={openLogin} />
        </>
      )}
      {ready && (
        <>
          <Text style={uiStyles.subheading}>프린트 제목</Text>
          <TextInput
            accessibilityLabel="프린트 제목"
            value={title}
            style={uiStyles.input}
            maxLength={36}
            onChangeText={setTitle}
            placeholder={defaultTitle}
            placeholderTextColor="#777"
            returnKeyType="done"
          />
          <View style={uiStyles.wrap}>
            <Chip label="별점순" selected={edition === "rating"} onPress={() => chooseEdition("rating")} />
            <Chip label="티어별" selected={edition === "tier"} onPress={() => chooseEdition("tier")} />
          </View>
          {edition === "rating" ? (
            <View style={uiStyles.wrap}>
              {criteria.map(item => (
                <Chip key={item.key} label={item.label} selected={theme === item.key} onPress={() => chooseTheme(item.key)} />
              ))}
            </View>
          ) : (
            <Text style={uiStyles.muted}>직접 정한 티어를 우선해요. 지정하지 않은 영화는 전체 별점으로 분류해요.</Text>
          )}
          {items.length ? (
            <>
              <Text style={uiStyles.muted}>영화별 최근 기록 기준　·　{items.length}편　·　총 {sheet.count}장</Text>
              <Action label={printNumber ? "한 번 더 프린트" : "프린트 시작"} onPress={print} />
              {printNumber > 0 && (
                <Receipt
                  key={printNumber + "/" + sheet.page + "/" + sheet.rows.map(item => item.movie.poster).join("|")}
                  title={title}
                  edition={edition}
                  theme={theme}
                  total={items.length}
                  sheet={sheet}
                  turnPage={setPage}
                />
              )}
            </>
          ) : <Empty>이 기준으로 평가한 영화가 없어요. 먼저 영화에 점수를 남겨 주세요.</Empty>}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6, color: "#252525" },
  tray: { backgroundColor: "#e8e7e3", borderRadius: 22, paddingBottom: 18, overflow: "hidden" },
  printer: { backgroundColor: "#202121", paddingHorizontal: 18, paddingTop: 17, paddingBottom: 8, gap: 15 },
  wordmark: { color: "#fff", fontSize: 20, fontWeight: "900", letterSpacing: -0.9 },
  indicator: { color: "#ff9a77", fontSize: 10, fontWeight: "700" },
  slot: { height: 10, backgroundColor: "#050505", borderRadius: 6 },
  window: { overflow: "hidden", marginHorizontal: 24, marginTop: -13 },
  paper: { backgroundColor: "#fff", paddingVertical: 19, paddingHorizontal: 14, borderTopWidth: 5, borderTopColor: accent },
  printTitle: { fontSize: 21, color: "#161616", fontWeight: "900", letterSpacing: -0.6, marginVertical: 9 },
  meta: { fontSize: 11, color: "#626262", marginBottom: 12 },
  film: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderColor: "#bbb" },
  rank: { minWidth: 18, color: "#161616", fontSize: 13, fontWeight: "800" },
  highlight: { color: "#c53812" },
  poster: { width: 36, borderRadius: 2 },
  details: { flex: 1, gap: 2 },
  filmTitle: { color: "#1b1b1b", fontSize: 13, fontWeight: "700" },
  detail: { color: "#666", fontSize: 10 },
  score: { color: "#bd3710", fontWeight: "800", fontSize: 17 },
  footer: { borderTopWidth: 1, borderColor: "#222", paddingTop: 13, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  barcode: { flexDirection: "row", gap: 1 },
  bar: { height: 23, backgroundColor: "#161616" },
});
