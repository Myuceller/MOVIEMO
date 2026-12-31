import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ComponentRef } from "react";
import {
  AccessibilityInfo, Animated, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View,
  useWindowDimensions,
} from "react-native";
import { Text, TextInput } from "./typography";
import { themes } from "@moviemo/domain";
import { useArchive } from "./archive";
import Feather from "@expo/vector-icons/Feather";
import { Action, LoadNotice, Poster, accent, useUiStyles } from "./archive/components";
import { createThemedStyles, useAppearance } from "./appearance";
import { DeviceStorageNotice } from "./workspace-header";
import { usePrintCompletion } from "./print-completion";
import { initialPrintJob, printDurationMs, updatePrintJob } from "./print-job";
import {
  canCapturePaper, printItems, printLayout, printPage, printRowHeight, rowsPerPage,
  type Edition, type PrintItem, type PrintTheme,
} from "./print-items";
import { shareImage } from "./share-image";
import { GuideTarget, useGuideScroll } from "./onboarding";
import { showAlert } from "./app-alert";

const defaultTitle = "MY SCENE COLLECTION";
const previewPadding = 17;
const paperInset = 24;
const criteria = [{ key: "overall", label: defineMessage("전체 별점") } as const, ...themes];

interface ReceiptProps {
  sheet: ReturnType<typeof printPage>;
  accountName: string;
  title: string;
  edition: Edition;
  theme: PrintTheme;
  total: number;
  turnPage: (page: number) => void;
  paperWidth: number;
  printId: number;
  onComplete: (printId: number) => void;
  onSplit: () => void;
  onCancel: () => void;
  sharing: boolean;
  setSharing: (value: boolean) => void;
}

function FilmRow({ item, rank, onReady }: {
  item: PrintItem;
  rank: string;
  onReady: (movieId: string) => void;
}) {
  const { t } = useI18n();
  const { origin } = useArchive();
  const { movie, score, watchedOn } = item;
  const ready = useCallback(() => onReady(movie.id), [movie.id, onReady]);
  return (
    <View style={styles.film}>
      <Text allowFontScaling={false} style={[styles.rank, rank === "S" && styles.highlight]}>{rank}</Text>
      <Poster movie={movie} origin={origin} style={styles.poster} onReady={ready} />
      <View style={styles.details}>
        <Text allowFontScaling={false} style={styles.filmTitle} numberOfLines={2} adjustsFontSizeToFit>{movie.title}</Text>
        <Text allowFontScaling={false} style={styles.detail} numberOfLines={1}>
          {movie.year ?? t("개봉일 미정")} · {movie.director || movie.genres.map(genre => t(genre)).join(" / ")}
        </Text>
        <Text allowFontScaling={false} style={styles.detail}>{watchedOn || t("관람일 미정")}</Text>
      </View>
      <Text allowFontScaling={false} style={styles.score}>{score?.toFixed(1) ?? "—"}</Text>
    </View>
  );
}

function Receipt({
  sheet, accountName, title, edition, theme, total, turnPage, paperWidth, printId, onComplete, onSplit,
  sharing, setSharing, onCancel,
}: ReceiptProps) {
  const { t } = useI18n();
  const uiStyles = useUiStyles();
  const { scale } = useWindowDimensions();
  const paper = useRef<ComponentRef<typeof View>>(null);
  const [slide] = useState(() => new Animated.Value(0));
  const [printing, setPrinting] = useState(true);
  const sharePending = useRef(false);
  const [paperHeight, setPaperHeight] = useState(0);
  const [loaded, setLoaded] = useState(() => new Set<string>());
  const idle = printId === 0;
  const ready = !idle && !printing && paperHeight > 0 && sheet.rows.every(item => loaded.has(item.movie.id));
  const single = sheet.count === 1;
  useEffect(() => {
    if (ready) onComplete(printId);
  }, [ready, printId, onComplete]);
  const category = edition === "tier" ? "TIER EDITION" : "RATING EDITION";
  const criterion = theme !== "overall" && criteria.find(item => item.key === theme)?.label;
  const markReady = useCallback((movieId: string) => {
    setLoaded(previous => previous.has(movieId) ? previous : new Set(previous).add(movieId));
  }, []);

  useEffect(() => {
    if (idle) return;
    let active = true;
    async function feedPaper() {
      const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled().catch(() => true);
      if (!active) return;
      Animated.timing(slide, {
        toValue: 1,
        duration: printDurationMs(reduceMotion),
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
  }, [idle, slide]);

  function reportShareError() {
    if (single && total > rowsPerPage) {
      showAlert(t("한 장으로 만들지 못했어요"), t("여러 장으로 나눠서 모든 영화를 공유할 수 있어요."), [
        { text: t("취소"), style: "cancel" },
        { text: t("나눠서 보기"), onPress: onSplit },
      ]);
      return;
    }
    showAlert(t("이미지를 공유하지 못했어요"), t("공유 기능을 사용할 수 있는지 확인한 후 다시 시도해 주세요."));
  }

  async function share() {
    if (!ready || sharing || sharePending.current) return;
    if (!canCapturePaper(paperWidth, paperHeight, scale)) {
      reportShareError();
      return;
    }
    sharePending.current = true;
    setSharing(true);
    try {
      // iOS의 기본 스크린 캡처는 화면보다 긴 이미지의 뒷부분을 비울 수 있다.
      await shareImage(paper, { useRenderInContext: true });
    } catch {
      reportShareError();
    } finally {
      sharePending.current = false;
      setSharing(false);
    }
  }

  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [-130, 0] });
  const shareLabel = single ? t("한 장의 PNG로 저장") : t("{page}번째 장을 PNG로 저장", { page: sheet.page });
  return (
    <>
      {!idle && !printing && !ready ? (
        <Action secondary label={t("포스터 대기 취소")} onPress={onCancel} />
      ) : (
        <Action secondary label={sharing ? t("이미지 만드는 중…") : shareLabel} disabled={!ready || sharing} onPress={share} />
      )}
      <Text style={uiStyles.muted} accessibilityLiveRegion="polite">
        {idle && t("옵션을 고르고 프린트 버튼을 눌러보세요.")}
        {!idle && !ready && (printing ? t("잠시만요, 장면이 나오고 있어요.") : t("포스터를 불러와 한 장에 담고 있어요."))}
        {ready && single && t("출력 완료. {total}편을 모두 한 장에 담았어요.", { total })}
        {ready && !single && t("출력 완료. 전체 {total}편 중 {first}–{last}번째 영화를 담았어요.", {
          total,
          first: sheet.offset + 1,
          last: sheet.offset + sheet.rows.length,
        })}
      </Text>
      <View style={styles.tray}>
        <View style={styles.printer}>
          <View style={uiStyles.between}>
            <Text style={styles.wordmark}>Moviemo.</Text>
            <Text style={styles.indicator}>●  {idle ? "READY" : ready ? "PRINT COMPLETE" : "PRINTING"}</Text>
          </View>
          <View style={styles.slot} />
        </View>
        {!idle && <View style={styles.window}>
          <Animated.View style={{ transform: [{ translateY }], opacity: slide }}>
            <View ref={paper} collapsable={false} style={[styles.paper, { width: paperWidth }]}
              onLayout={event => setPaperHeight(event.nativeEvent.layout.height)}>
              <View style={uiStyles.between}>
                <Text allowFontScaling={false} style={styles.paperBrand}>Moviemo.</Text>
                <Text allowFontScaling={false} style={styles.caption}>PERSONAL{"\n"}FILM ARCHIVE</Text>
              </View>
              <Text allowFontScaling={false} style={styles.printTitle} numberOfLines={2} adjustsFontSizeToFit>{title.trim() || defaultTitle}</Text>
              <View style={uiStyles.between}>
                <Text allowFontScaling={false} style={styles.meta} numberOfLines={2} adjustsFontSizeToFit>
                  {accountName.toUpperCase()} / {total} {total === 1 ? "FILM" : "FILMS"} / {category}
                  {criterion && ` / ${t(criterion)}`}
                </Text>
                {!single && <Text allowFontScaling={false} style={styles.meta}>{sheet.page} / {sheet.count}</Text>}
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
                <Text allowFontScaling={false} style={styles.caption}>COLLECT SCENES.{"\n"}KEEP YOUR POINT OF VIEW.</Text>
                <View style={styles.barcode}>
                  {Array.from({ length: 27 }, (_, index) => (
                    <View key={index} style={[styles.bar, { width: index % 3 === 0 ? 3 : 1 }]} />
                  ))}
                </View>
              </View>
            </View>
          </Animated.View>
        </View>}
      </View>
      {!idle && sheet.count > 1 && (
        <View style={uiStyles.between}>
          <Action label={t("이전 장")} secondary disabled={!ready || sheet.page === 1 || sharing} onPress={() => turnPage(sheet.page - 1)} />
          <Text style={uiStyles.muted}>{sheet.page} / {sheet.count}</Text>
          <Action label={t("다음 장")} secondary disabled={!ready || sheet.page === sheet.count || sharing} onPress={() => turnPage(sheet.page + 1)} />
        </View>
      )}
    </>
  );
}

export function PrintScreen({ accountName }: { accountName?: string }) {
  const { t } = useI18n();
  const form = useFormStyles();
  const { colors } = useAppearance();
  const { width, scale } = useWindowDimensions();
  const [contentWidth, setContentWidth] = useState(width);
  const [choicesOpen, setChoicesOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrate, setVibrate] = useState(false);
  const notifyCompletion = usePrintCompletion(soundEnabled, vibrate);
  const [separatePages, setSeparatePages] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const previewTop = useRef(0);
  const { archive, ready, loading, refresh, error } = useArchive();
  const [edition, setEdition] = useState<Edition>("rating");
  const [theme, setTheme] = useState<PrintTheme>("overall");
  const [title, setTitle] = useState(defaultTitle);
  const [page, setPage] = useState(1);
  const [job, dispatch] = useReducer(updatePrintJob, initialPrintJob);
  const [sharing, setSharing] = useState(false);
  const printing = job.status === "printing";
  const optionsLocked = printing || sharing;
  const printNumber = job.status === "idle" ? 0 : job.id;
  const finishPrint = useCallback((id: number) => dispatch({ type: "complete", id }), []);
  useEffect(() => {
    if (job.status === "done") notifyCompletion(job.id);
  }, [job, notifyCompletion]);
  const items = useMemo(() => printItems(archive, edition, theme), [archive, edition, theme]);
  const availableWidth = contentWidth - 2 * (previewPadding + paperInset);
  const { paperWidth, fitsOneSheet } = printLayout(items.length, availableWidth, scale);
  const format = fitsOneSheet && !separatePages ? "single" : "pages";
  const sheet = printPage(items, page, format);
  const printAction = printNumber ? t("한 번 더 프린트") : t("프린트 시작");
  const printLabel = printing ? t("장면을 인쇄하고 있어요…") : printAction;
  const canPrint = ready && items.length > 0 && !optionsLocked;

  function setPageFormat(split: boolean) {
    setSeparatePages(split);
    setPage(1);
    if (printNumber) scroll.current?.scrollTo({ y: previewTop.current });
  }

  function turnPage(nextPage: number) {
    setPage(nextPage);
    scroll.current?.scrollTo({ y: previewTop.current });
  }

  function chooseEdition(next: Edition) {
    setChoicesOpen(false);
    setEdition(next);
    setSeparatePages(false);
    if (next === "tier") setTheme("overall");
    setPage(1);
    dispatch({ type: "reset" });
  }

  function chooseTheme(next: PrintTheme) {
    setChoicesOpen(false);
    setTheme(next);
    setSeparatePages(false);
    setPage(1);
    dispatch({ type: "reset" });
  }

  function print() {
    if (!canPrint) return;
    Keyboard.dismiss();
    setChoicesOpen(false);
    if (printNumber > 0) scroll.current?.scrollTo({ y: previewTop.current });
    dispatch({ type: "start" });
  }

  const scrollToGuide = useCallback((y: number) => {
    scroll.current?.scrollTo({ y, animated: false });
  }, [scroll]);
  const guide = useGuideScroll("print", scrollToGuide);

  return (
    <ScrollView ref={scroll} scrollEnabled={!guide.isScrollLocked} contentContainerStyle={form.page} keyboardShouldPersistTaps="handled"
      onLayout={event => setContentWidth(event.nativeEvent.layout.width)}
      automaticallyAdjustKeyboardInsets removeClippedSubviews={false}>
      <DeviceStorageNotice />
      <View style={form.intro}>
        <Text style={form.caption}>06 / THE PRINT ROOM</Text>
        <Text style={form.title}>{t("취향을 한 장에.")} <Text style={form.english}>Print it.</Text></Text>
        <Text style={form.lead}>{t("모아둔 장면을 꺼내어, 나만의 영화 포스터로.")}</Text>
      </View>
      {error && <LoadNotice loading={loading} error={error} refresh={refresh} />}
      {(ready || loading) && (
        <View style={form.options} onLayout={guide.onTargetLayout}>
          <Text style={form.caption}>PRINT OPTIONS</Text>
          <Text style={form.label}>{t("프린트 제목")}</Text>
          <TextInput accessibilityLabel={t("프린트 제목")} value={title} style={form.input} maxLength={36}
            editable={!optionsLocked}
            onChangeText={text => { setTitle(text); dispatch({ type: "reset" }); }}
            placeholder={defaultTitle} placeholderTextColor={colors.muted} returnKeyType="done" />
          <Text style={form.label}>{t("어떻게 모아볼까요?")}</Text>
          <GuideTarget step="print">
            <View style={form.switch} accessibilityRole="radiogroup">
              {(["rating", "tier"] as const).map(value => (
                <Pressable key={value} disabled={optionsLocked} accessibilityRole="radio" accessibilityState={{ checked: edition === value }}
                  style={[form.option, edition === value && form.checked]} onPress={() => chooseEdition(value)}>
                  <Text style={[form.choice, edition === value && form.bold]}>{value === "rating" ? t("별점순") : t("티어별")}</Text>
                </Pressable>
              ))}
            </View>
          </GuideTarget>
          {edition === "rating" && (
            <>
              <Text style={form.label}>{t("평가 기준")}</Text>
              <Pressable accessibilityRole="button" disabled={optionsLocked} accessibilityState={{ expanded: choicesOpen }} style={form.selector}
                onPress={() => setChoicesOpen(value => !value)}>
                <Text style={form.bold}>{t(criteria.find(item => item.key === theme)?.label ?? "")}</Text>
                <Feather name={choicesOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.text} />
              </Pressable>
              {choicesOpen && criteria.map(item => (
                <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: theme === item.key }}
                  style={form.selector} onPress={() => chooseTheme(item.key)}>
                  <Text style={form.bold}>{t(item.label)}</Text>
                  {item.key === theme && <Feather name="check" size={18} color={colors.accentText} />}
                </Pressable>
              ))}
            </>
          )}
          <Text style={form.hint}>
            {edition === "tier" ? t("직접 정한 티어를 우선해요. 지정하지 않은 영화는 전체 별점으로 분류해요.")
              : t("평가를 남긴 영화가 높은 점수부터 차례로 담겨요.")}
          </Text>
          <View style={form.feedbackRow}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: soundEnabled }}
              onPress={() => setSoundEnabled(value => !value)} style={form.feedback}>
              <Feather name={soundEnabled ? "check-square" : "square"} size={16} color={soundEnabled ? colors.accentText : colors.muted} />
              <Feather name={soundEnabled ? "volume-2" : "volume-x"} size={15} color={colors.text} />
              <Text style={form.body}>{t("출력 완료 소리")}</Text>
            </Pressable>
            {Platform.OS === "ios" && (
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: vibrate }} onPress={() => setVibrate(value => !value)}
                style={form.feedback}>
                <Feather name={vibrate ? "check-square" : "square"} size={16} color={vibrate ? colors.accentText : colors.muted} />
                <Feather name="smartphone" size={15} color={colors.text} />
                <Text style={form.body}>{t("출력 완료 진동")}</Text>
              </Pressable>
            )}
          </View>
          {items.length > rowsPerPage && (fitsOneSheet ? (
            <Pressable accessibilityRole="checkbox" disabled={optionsLocked} accessibilityState={{ checked: separatePages }}
              onPress={() => setPageFormat(!separatePages)} style={form.feedback}>
              <Feather name={separatePages ? "check-square" : "square"} size={16} color={separatePages ? colors.accentText : colors.muted} />
              <Text style={form.body}>{t("{count}편씩 나눠서 출력", { count: rowsPerPage })}</Text>
            </Pressable>
          ) : (
            <Text style={form.splitNotice}>{t("한 장에 담기엔 이미지가 커서 {count}편씩 나눠요. 각 장을 따로 저장해 주세요.", { count: rowsPerPage })}</Text>
          ))}
          <View style={form.summary}>
            <Text style={form.body}>{t("선택한 영화")}</Text>
            <Text style={form.bold}>{ready && sheet.count > 1 && t("총 {count}장", { count: sheet.count }) + " · "}{ready ? items.length : "…"} {items.length === 1 ? "FILM" : "FILMS"}</Text>
          </View>
          <Pressable accessibilityRole="button" disabled={!canPrint} accessibilityState={{ disabled: !canPrint, busy: printing }}
            style={[form.print, !canPrint && form.disabled]} onPress={print}>
            <Feather name="printer" size={17} color="#fff" />
            <Text style={form.buttonText}>{printLabel}</Text>
          </Pressable>
          {ready && !items.length && <Text style={form.hint}>{t("이 기준으로 평가한 영화가 없어요. 먼저 영화에 점수를 남겨 주세요.")}</Text>}
        </View>
      )}
      {(ready || loading) && (
        <View style={form.preview} onLayout={event => {
          previewTop.current = event.nativeEvent.layout.y;
          if (printNumber > 0) scroll.current?.scrollTo({ y: previewTop.current });
        }}>
          <Receipt key={printNumber ? JSON.stringify([printNumber, sheet.page, sheet.rows.map(item => [item.movie.id, item.movie.poster])]) : "idle"}
            title={title} accountName={accountName ?? t("나의 계정")} edition={edition} theme={theme} total={items.length}
            sheet={sheet} turnPage={turnPage} paperWidth={paperWidth} printId={printNumber}
            sharing={sharing} setSharing={setSharing} onCancel={() => dispatch({ type: "reset" })}
            onComplete={finishPrint} onSplit={() => setPageFormat(true)} />
        </View>
      )}
    </ScrollView>
  );
}

const useFormStyles = createThemedStyles(colors => StyleSheet.create({
  page: { paddingBottom: 108 },
  intro: { marginHorizontal: 17, paddingTop: 32, paddingBottom: 27, gap: 14, borderBottomWidth: 1, borderColor: colors.text },
  caption: { fontSize: 13, fontWeight: "600", color: colors.muted, letterSpacing: 1, lineHeight: 18 },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -1.2, color: colors.text, lineHeight: 36 },
  english: { color: colors.muted },
  lead: { fontSize: 16, fontWeight: "500", lineHeight: 24, color: colors.secondary },
  options: { marginHorizontal: 17, paddingTop: 26 },
  label: { fontSize: 14, fontWeight: "700", marginTop: 18, marginBottom: 9, lineHeight: 19, color: colors.text },
  input: {
    minHeight: 45, paddingHorizontal: 12, fontSize: 16, fontWeight: "700", color: colors.text,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  switch: { flexDirection: "row", backgroundColor: colors.subtle, borderRadius: 26, padding: 4 },
  option: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", borderRadius: 26 },
  checked: { backgroundColor: colors.selected, boxShadow: "0 2px 8px #0000001a" },
  choice: { fontSize: 15, fontWeight: "600", color: colors.muted },
  bold: { fontSize: 15, fontWeight: "700", color: colors.text },
  selector: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, minHeight: 47,
  },
  hint: { fontSize: 13, lineHeight: 21, color: colors.muted, marginTop: 20 },
  feedbackRow: { flexDirection: "row", flexWrap: "wrap", columnGap: 22 },
  splitNotice: { fontSize: 13, lineHeight: 21, color: colors.muted, marginBottom: 16 },
  feedback: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 52, marginTop: 4 },
  body: { fontSize: 14, color: colors.text },
  summary: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1,
    borderColor: colors.border, paddingTop: 18, marginBottom: 34,
  },
  print: {
    minHeight: 50, borderRadius: 28, backgroundColor: "#f44218", flexDirection: "row",
    justifyContent: "center", gap: 9, alignItems: "center",
  },
  disabled: { opacity: 0.5 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  preview: { padding: previewPadding, gap: 14 },
}));
const styles = StyleSheet.create({
  caption: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6, color: "#252525" },
  tray: { backgroundColor: "#e8e7e3", borderRadius: 22, paddingBottom: 18, overflow: "hidden" },
  printer: { backgroundColor: "#202121", paddingHorizontal: 18, paddingTop: 17, paddingBottom: 8, gap: 15 },
  wordmark: { color: "#fff", fontSize: 20, fontWeight: "900", letterSpacing: -0.9 },
  indicator: { color: "#ff9a77", fontSize: 10, fontWeight: "700" },
  slot: { height: 10, backgroundColor: "#050505", borderRadius: 6 },
  window: { overflow: "hidden", marginHorizontal: paperInset, marginTop: -13 },
  paper: { alignSelf: "center", backgroundColor: "#fff", paddingVertical: 19, paddingHorizontal: 14, borderTopWidth: 5, borderTopColor: accent },
  paperBrand: { color: "#161616", fontSize: 22, fontWeight: "900", letterSpacing: -1.2 },
  printTitle: { fontSize: 21, color: "#161616", fontWeight: "900", letterSpacing: -0.6, marginVertical: 9 },
  meta: { flexShrink: 1, fontSize: 11, color: "#626262", marginBottom: 12 },
  film: { flexDirection: "row", alignItems: "center", gap: 7, height: printRowHeight, borderTopWidth: StyleSheet.hairlineWidth, borderColor: "#bbb" },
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
