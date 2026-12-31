import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import {
  
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { randomUUID } from "expo-crypto";
import { loadMovieDetail } from "../movie-data";
import { GuideOverlay, GuideTarget, useGuide } from "../onboarding";
import { useWatchAvailability } from "../movie-detail/movie-watch-availability";
import { personalTiers, themes } from "@moviemo/domain";
import { getRecordDeletionDetails } from "@moviemo/domain/personal-archive";
import type { ArchiveLog, ArchiveThemeKey, Movie, MovieDetail } from "@moviemo/types";
import type { ArchiveStore } from "./store";
import { Calendar } from "./calendar";
import { Action, LoadNotice, SkeletonBlock, useUiStyles } from "./components";
import { isSameLog, seoulDate, validViewingDate } from "./model";
import { Rating } from "./rating";
import { RatingComparison } from "./rating-comparison";
import { recordPalette, useRecordPalette } from "./record-palette";
import { RecordSwitch } from "./record-switch";
import { mergeRecordDraft, recordForSave, viewingHistory, type RecordConflict } from "./record-model";
import { RecordFilm, RecordView } from "./record-view";
import { AlertHost, showAlert } from "../app-alert";
import { useSheetDrag } from "../sheet-drag";

const guideStepsOnRecord = ["rating", "details", "save"] as const;
// 포스터를 눌러 창이 열리는 순간부터 연습 화면이다.
const practiceSteps: readonly string[] = ["poster", ...guideStepsOnRecord];

// 상세 화면을 다녀오는 동안 작성하던 내용을 기억한다.
interface EditorMemory {
  key: string;
  original?: ArchiveLog;
  initial: ArchiveLog;
  draft: ArchiveLog;
  deferredRating: number | null;
  rateLater: boolean;
}

interface RecordDialogProps {
  origin: string;
  movie: Movie;
  entryId?: string;
  initialDate?: string;
  store: ArchiveStore;
  snapshot: ReturnType<ArchiveStore["getSnapshot"]>;
  onClose: () => void;
  onSaved: () => void;
  onDetails?: (movie: Movie) => void;
  hidden?: boolean;
}

function makeDraft(movieId: string, date: string): ArchiveLog {
  return {
    id: randomUUID(),
    movieId,
    createdAt: "", // 신규 기록의 생성 시각은 저장을 누를 때 확정한다.
    watchedOn: date,
    review: "",
    rating: null,
    themes: {},
    spoiler: false,
  };
}

function MenuItem({ label, current, onPress }: { label: string; current?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <FeedbackButton accessibilityRole="menuitem" accessibilityState={{ selected: current }} style={styles.menuItem}
      onPress={onPress}>
      <Text style={[styles.menuLabel, current && styles.menuCurrent]}>{label}</Text>
    </FeedbackButton>
  );
}

function ViewingFields({ draft, onChange }: { draft: ArchiveLog; onChange: (changes: Partial<ArchiveLog>) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const palette = useRecordPalette();
  const { watchedOn, tier } = draft;
  const today = seoulDate();
  const yesterday = seoulDate(-1);
  const [panel, setPanel] = useState<"date" | "tier" | "calendar" | null>(null);
  const [month, setMonth] = useState((watchedOn || today).slice(0, 7));

  function select(changes: Partial<ArchiveLog>) {
    setPanel(null);
    onChange(changes);
  }

  function field(key: "date" | "tier", label: string, value: string) {
    const expanded = panel === key || (key === "date" && panel === "calendar");
    return (
      <View style={styles.pair}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <FeedbackButton accessibilityRole="button" accessibilityLabel={label + " " + value}
          accessibilityState={{ expanded }} style={styles.selector}
          onPress={() => {
            if (key === "date") setMonth((watchedOn || today).slice(0, 7));
            setPanel(expanded ? null : key);
          }}>
          <Text style={styles.selected} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
          <Ionicons name={key === "date" ? "calendar-outline" : "chevron-down"} color={palette.subtle} size={18} />
        </FeedbackButton>
      </View>
    );
  }

  return (
    <View style={styles.field}>
      <View style={styles.actions}>
        {field("date", t("관람일"), watchedOn || t("기억나지 않음"))}
        {field("tier", t("나의 티어"), tier || t("자동 분류"))}
      </View>
      {panel === "date" && (
        <View style={styles.menu}>
          <MenuItem label={t("오늘")} current={watchedOn === today} onPress={() => select({ watchedOn: today })} />
          <MenuItem label={t("어제")} current={watchedOn === yesterday} onPress={() => select({ watchedOn: yesterday })} />
          <MenuItem label={t("날짜 직접 선택")} onPress={() => setPanel("calendar")} />
          <MenuItem label={t("기억나지 않음")} current={!watchedOn} onPress={() => select({ watchedOn: "" })} />
        </View>
      )}
      {panel === "calendar" && (
        <Calendar month={month} onMonth={setMonth} selected={watchedOn} onDay={day => select({ watchedOn: day })} />
      )}
      {panel === "tier" && (
        <View style={styles.menu}>
          <MenuItem label={t("별점에 따라 자동 분류")} current={!tier} onPress={() => select({ tier: undefined })} />
          {personalTiers.map(option => (
            <MenuItem key={option} label={option} current={option === tier} onPress={() => select({ tier: option })} />
          ))}
        </View>
      )}
    </View>
  );
}

const themeIcons = {
  ost: "musical-notes-outline",
  visual: "scan-outline",
  story: "reorder-four-outline",
  direction: "film-outline",
} as const;

function ScoreFields({ draft, onChange }: { draft: ArchiveLog; onChange: (changes: Partial<ArchiveLog>) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const palette = useRecordPalette();
  const [expanded, setExpanded] = useState(true);
  function changeScore(key: ArchiveThemeKey, score?: number) {
    const next = { ...draft.themes };
    if (score === undefined) delete next[key];
    else next[key] = score;
    onChange({ themes: next });
  }

  return (
    <View style={styles.themes}>
      <FeedbackButton style={styles.themesHeading} accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}>
        <Text style={styles.themesTitle}>{t("이 영화의 매력 포인트")}</Text>
        <Text style={styles.optional}>{t("선택")}</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={palette.subtle} style={styles.end} />
      </FeedbackButton>
      {expanded && <Text style={styles.themesHint}>{t("세부 평가가 쌓일수록 추천이 정교해져요")}</Text>}
      {expanded && themes.map(({ key, label }) => {
        const score = draft.themes[key];
        return (
          <View key={key} style={styles.themeRow}>
            <View style={styles.themeName}>
              <Ionicons name={themeIcons[key]} size={18} color={palette.gray} />
              <Text style={styles.themeLabel} numberOfLines={1} adjustsFontSizeToFit>{t(label)}</Text>
            </View>
            {score === undefined ? (
              <FeedbackButton accessibilityRole="button" style={styles.themeAdd} onPress={() => changeScore(key, 4)}>
                <Ionicons name="add" size={14} color={palette.subtle} />
                <Text style={styles.themeAddLabel}>{t("평가 남기기")}</Text>
              </FeedbackButton>
            ) : (
              <>
                <Rating inline label={t("{label} 별점", { label: t(label) })} value={score} onChange={rating => changeScore(key, rating)} />
                <FeedbackButton accessibilityRole="button" accessibilityLabel={t("{theme} 평가 지우기", { theme: t(label) })}
                  style={styles.themeClear} onPress={() => changeScore(key)}>
                  <Ionicons name="close" size={16} color={palette.faint} />
                </FeedbackButton>
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

interface EditorProps extends RecordDialogProps {
  children: ReactNode;
  memoryKey: string;
  remembered?: EditorMemory;
  remember: (memory: EditorMemory) => void;
  history: ArchiveLog[];
  entry?: ArchiveLog;
  selectEntry: (entry: ArchiveLog | undefined) => void;
  setDirty: (dirty: boolean) => void;
}

function RecordEditor({
  origin, movie, history, entry, initialDate, store, snapshot, onClose, onSaved, selectEntry, setDirty, children,
  memoryKey, remembered: rememberedProp, remember,
}: EditorProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const palette = useRecordPalette();
  const { colors } = useAppearance();
  // 새로고침이나 저장 재시도에도 새 기록의 ID와 편집을 시작한 시점의 원본은 바뀌지 않는다.
  // 다시 열린 창은 처음 한 번만 기억해 둔 내용을 가져온다.
  const [remembered] = useState(() => rememberedProp?.key === memoryKey ? rememberedProp : undefined);
  const [original, setOriginal] = useState(remembered ? remembered.original : entry);
  const [initial, setInitial] = useState(() => remembered?.initial ?? entry ?? makeDraft(movie.id, initialDate ?? seoulDate()));
  const [draft, setDraft] = useState(remembered?.draft ?? initial);
  const [deferredRating, setDeferredRating] = useState(remembered?.deferredRating ?? null);
  const [rateLater, setRateLater] = useState(remembered?.rateLater ?? entry?.rating === null);
  const [adjustingRating, setAdjustingRating] = useState(false);
  const [conflicts, setConflicts] = useState<RecordConflict[]>();
  const [deleted, setDeleted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const { saving, loading, error } = snapshot;
  const { currentStep, goNext } = useGuide();
  const isPractice = practiceSteps.includes(currentStep ?? "");
  const [scoreSectionY, setScoreSectionY] = useState<number>();
  const [recordSectionY, setRecordSectionY] = useState<number>();
  const current = history.find(log => log.id === draft.id);
  const hasConflict = !isSameLog(original, current);
  const validDate = validViewingDate(draft.watchedOn, seoulDate());
  const savedEntry = original ?? history[0];
  const hasRating = savedEntry?.rating != null;

  useEffect(() => {
    remember({ key: memoryKey, original, initial, draft, deferredRating, rateLater });
  }, [remember, memoryKey, original, initial, draft, deferredRating, rateLater]);

  useEffect(() => {
    if (error || hasConflict || conflicts || deleted) scroll.current?.scrollToEnd({ animated: true });
  }, [error, hasConflict, conflicts, deleted]);

  // 별점 안내가 시작되면 실제 입력 칸이 보이는 위치로 옮긴다.
  useEffect(() => {
    const y = currentStep === "rating" ? recordSectionY : currentStep === "details" ? scoreSectionY : undefined;
    if (y !== undefined) scroll.current?.scrollTo({ y, animated: true });
  }, [currentStep, recordSectionY, scoreSectionY]);

  function update(changes: Partial<ArchiveLog>) {
    const next = { ...draft, ...changes };
    setDirty(!isSameLog(initial, next));
    setDraft(next);
  }

  function changeRating(rating: number) {
    update({ rating });
  }

  async function save() {
    // 안내에서 입력한 값은 연습이므로 보관함에 저장하지 않는다.
    if (isPractice) {
      goNext();
      onClose();
      return;
    }
    const record = recordForSave(draft, original);
    if (await store.saveRecord(movie, record, original)) onSaved();
  }

  function confirmDeletion() {
    if (!original || hasConflict || saving || loading || deleting) return;
    const details = getRecordDeletionDetails(history, original, t);
    const message = [
      movie.title,
      details.summary,
      "",
      details.description,
      t("삭제 후에는 복구할 수 없어요."),
    ].join("\n");
    showAlert(t("이 관람 기록을 삭제할까요?"), message, [
      { text: t("취소"), style: "cancel" },
      {
        text: t("이 기록 삭제"),
        style: "destructive",
        onPress: async () => {
          setDeleting(true);
          if (await store.deleteRecord(original)) onClose();
          else setDeleting(false);
        },
      },
    ]);
  }

  function reconcile() {
    if (!current) {
      const fresh = makeDraft(movie.id, initialDate ?? seoulDate());
      const restored = { ...draft, id: fresh.id, createdAt: fresh.createdAt };
      setOriginal(undefined);
      setInitial(fresh);
      setDraft(restored);
      setDeleted(true);
      setConflicts(undefined);
      setDirty(!isSameLog(fresh, restored));
      return;
    }
    const { merged, conflicts } = mergeRecordDraft(initial, draft, current);
    setOriginal(current);
    setInitial(current);
    setDraft(merged);
    setRateLater(merged.rating === null);
    setDeferredRating(null);
    setConflicts(conflicts);
    setDirty(!isSameLog(current, merged));
  }

  function handleSubmit() {
    if (hasConflict) {
      reconcile();
      return;
    }
    void save();
  }

  function submitLabel() {
    if (deleting) return t("기록 수정하기");
    if (saving) return t("저장 중…");
    if (hasConflict) return t("최신 기록과 비교하기");
    if (deleted) return t("새 기록으로 저장");
    if (conflicts?.length) return t("작성한 내용으로 수정하기");
    return original ? t("기록 수정하기") : t("저장하기");
  }

  const isSubmitDisabled = saving || loading || (!hasConflict && !validDate);
  const submitButton = (
    <FeedbackButton accessibilityRole="button" accessibilityState={{ disabled: isSubmitDisabled }}
      disabled={isSubmitDisabled} onPress={handleSubmit} style={[styles.submit, isSubmitDisabled && styles.disabled]}>
      <Ionicons name="checkmark" size={18} color={palette.onInk} />
      <Text style={styles.submitLabel}>{submitLabel()}</Text>
    </FeedbackButton>
  );

  return (
    <>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        scrollEnabled={!isPractice}
        contentContainerStyle={[styles.body, isPractice && styles.practiceSpace]}>
        <View pointerEvents={saving ? "none" : "auto"} style={styles.form}>
          {children}
          <View style={styles.record} onLayout={event => setRecordSectionY(event.nativeEvent.layout.y)}>
            <View style={styles.tabs}>
              <Text style={styles.tab}>{t("나의 기록")}</Text>
            </View>
            <View style={styles.ratingHeading}>
              <View style={styles.ratingTitle}>
                <Text style={styles.question}>{t("이 영화, 어땠나요?")}</Text>
              </View>
              <View style={styles.later}>
                <Text style={styles.laterLabel}>{t("별점은 나중에")}</Text>
                <RecordSwitch label={t("별점은 나중에")} value={rateLater} onColor={colors.accent}
                  onChange={next => {
                    if (next) setDeferredRating(draft.rating);
                    setRateLater(next);
                    update({ rating: next ? null : deferredRating });
                  }} />
              </View>
            </View>
            <View pointerEvents={rateLater ? "none" : "auto"} accessibilityElementsHidden={rateLater}
              importantForAccessibility={rateLater ? "no-hide-descendants" : "auto"}>
              <GuideTarget step="rating">
                <Rating label={t("나의 별점")} value={draft.rating} disabled={rateLater}
                  status={(
                    <View style={styles.badges}>
                      <Text style={[styles.badge, history.length > 0 && styles.complete]}>{history.length ? t("관람 완료") : t("아직 안봄")}</Text>
                      <Text style={[styles.badge, hasRating && styles.complete]}>{hasRating ? t("평가 완료") : t("평가 전")}</Text>
                    </View>
                  )}
                  onAdjustingChange={setAdjustingRating} onChange={changeRating} />
              </GuideTarget>
            </View>
            {draft.rating !== null && (
              <RatingComparison origin={origin} archive={snapshot.archive} overview={snapshot.overview} movieId={movie.id}
                rating={draft.rating} isAdjusting={adjustingRating} />
            )}
          </View>
          <ViewingFields draft={draft} onChange={update} />
          {!validDate && <Text style={uiStyles.error}>{t("오늘까지의 날짜를 골라 주세요.")}</Text>}
          <View style={styles.pairColumn}>
            <Text style={styles.fieldLabel}>{t("기억하고 싶은 이야기")}</Text>
            <TextInput
              accessibilityLabel={t("리뷰")}
              multiline
              editable={!saving}
              maxLength={5000}
              value={draft.review}
              onChangeText={review => update({ review })}
              placeholder={t("어떤 장면이 오래 남았나요?")}
              placeholderTextColor={palette.subtle}
              style={styles.review}
            />
          </View>
          <View style={uiStyles.between}>
            <Text style={styles.spoiler}>{t("리뷰에 스포일러가 있어요")}</Text>
            <RecordSwitch label={t("스포일러 표시")} value={draft.spoiler} onColor={palette.ink}
              onChange={spoiler => update({ spoiler })} />
          </View>
          <View onLayout={event => setScoreSectionY(event.nativeEvent.layout.y)}>
            <GuideTarget step="details">
              <ScoreFields draft={draft} onChange={update} />
            </GuideTarget>
          </View>
          {history.length > 0 && (
            <View style={styles.field}>
              <Text style={uiStyles.subheading}>{t("이 영화와의 기록 · {count}회", { count: history.length })}</Text>
              {history.map(log => (
                <FeedbackButton
                  key={log.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: log.id === original?.id }}
                  onPress={() => selectEntry(log)}
                  style={[styles.previous, log.id === original?.id && styles.activeEntry]}
                >
                  <View style={uiStyles.between}>
                    <Text style={styles.date}>{log.watchedOn || t("관람일 미정")}</Text>
                    <Text style={styles.date}>{log.rating == null ? t("미평가") : "★ " + log.rating.toFixed(1)}</Text>
                  </View>
                  {!!log.review && <Text style={uiStyles.muted} numberOfLines={1}>{log.spoiler ? t("스포일러 포함") : log.review}</Text>}
                </FeedbackButton>
              ))}
              {original && <Action secondary label={t("＋ 재관람 기록 추가")} onPress={() => selectEntry(undefined)} />}
            </View>
          )}
          {(error || loading) && <LoadNotice error={error} refresh={store.refresh} loading={loading} />}
          {hasConflict && <Text accessibilityRole="alert" style={uiStyles.error}>{t("저장된 기록이 바뀌었어요. 최신 내용을 확인해 주세요.")}</Text>}
          {!hasConflict && deleted && <Text style={uiStyles.muted}>{t("다른 곳에서 이 기록을 삭제했어요. 작성 중인 내용은 새 관람 기록으로 저장할 수 있어요.")}</Text>}
          {!hasConflict && conflicts && (
            <View style={styles.field} accessibilityLiveRegion="polite">
              <Text style={styles.date}>{conflicts.length ? t("양쪽에서 수정한 항목이 있어요") : t("최신 기록을 반영했어요. 확인 후 저장해 주세요.")}</Text>
              {conflicts.map(({ label, latestValue }) => <Text key={label} style={uiStyles.muted}>{t("최신 {label} · {value}", { label, value: latestValue })}</Text>)}
              {conflicts.length > 0 && <Text style={uiStyles.muted}>{t("저장하면 편집창에 입력한 내용으로 변경돼요.")}</Text>}
            </View>
          )}
        </View>
      </ScrollView>
      <View style={[styles.footer, styles.actions]}>
        {original && !hasConflict && (
          <FeedbackButton
            accessibilityRole="button"
            disabled={saving || loading}
            onPress={confirmDeletion}
            style={({ pressed }) => [
              styles.deleteRecord,
              (pressed || saving || loading) && styles.disabled,
            ]}
          >
            <Ionicons name="trash-outline" color={colors.error} size={17} />
            <Text style={styles.deleteLabel}>{deleting ? t("삭제 중…") : t("기록 삭제")}</Text>
          </FeedbackButton>
        )}
        <View style={styles.saveSlot}>
          <GuideTarget step="save">{submitButton}</GuideTarget>
        </View>
      </View>
    </>
  );
}

function ignoreDirty() {
  // 연습 입력은 닫을 때 확인하지 않는다.
}

export function RecordDialog(props: RecordDialogProps) {
  const { region, t } = useI18n();
  const uiStyles = useUiStyles();
  const styles = useStyles();
  const palette = useRecordPalette();
  const { origin, movie, snapshot, store, onClose, onDetails, hidden } = props;
  const [editorMemory, setEditorMemory] = useState<EditorMemory>();
  const { currentStep } = useGuide();
  const isPractice = practiceSteps.includes(currentStep ?? "");
  const { archive, revision, saving } = snapshot;
  const offers = useWatchAvailability(origin, movie.source === "tmdb" ? movie.id : undefined);
  const [details, setDetails] = useState<MovieDetail | null>(null);
  const [dirty, setDirty] = useState(false);
  const [editor, setEditor] = useState({
    id: props.entryId,
    rewatch: props.initialDate !== undefined,
    editing: false,
    version: 0,
  });
  const saved = archive.watchlist.includes(movie.id);
  const history = viewingHistory(archive.logs, movie.id);
  // 기본 선택은 최근 입력한 회차, 목록 순서는 실제 관람일 기준이다.
  const latest = history.reduce<ArchiveLog | undefined>((current, log) => {
    return !current || log.createdAt > current.createdAt ? log : current;
  }, undefined);
  const entry = editor.id ? history.find(log => log.id === editor.id) : latest;
  const viewed = editor.rewatch || editor.editing || dirty || isPractice ? undefined : entry;
  const displayMovie = details ?? movie;

  useEffect(() => {
    if (movie.source !== "tmdb" || ("director" in movie && (!("detailLoaded" in movie) || movie.detailLoaded))) return;
    const controller = new AbortController();
    // 상세 API가 일시적으로 실패해도 이미 받은 영화 정보로 기록할 수 있다.
    void loadMovieDetail({ baseUrl: origin, id: movie.id, signal: controller.signal }).then(result => {
      if (!controller.signal.aborted && result.id === movie.id) setDetails(result);
    }).catch(() => {});
    return () => controller.abort();
  }, [origin, movie, region, t]);

  function confirmDiscard(next: () => void) {
    if (saving) return;
    if (!dirty) return next();
    showAlert(t("작성한 내용을 버릴까요?"), t("아직 저장하지 않은 내용이 있어요."), [
      { text: t("계속 작성"), style: "cancel" },
      { text: t("버리기"), style: "destructive", onPress: next },
    ]);
  }

  function selectEntry(log?: ArchiveLog) {
    confirmDiscard(() => {
      setDirty(false);
      setEditor({ id: log?.id, rewatch: !log, editing: false, version: editor.version + 1 });
    });
  }

  // 창을 닫지 않고 숨기므로 작성 중인 내용을 버릴지 묻지 않는다.
  function openDetails() {
    if (!saving) onDetails?.(displayMovie);
  }

  const drag = useSheetDrag({ onDismiss: () => confirmDiscard(onClose), canSlide: !dirty, disabled: saving });

  // 손잡이와 제목 줄은 스크롤 밖에 두어 언제든 끌어 닫을 수 있게 한다.
  const header = (
    <View {...drag.handlers} style={styles.sheetHeader}>
      <View style={styles.grabber} />
      <View style={styles.head}>
        <Text style={styles.title} numberOfLines={2}>{viewed ? t("나의 기록") : movie.title}</Text>
        <FeedbackButton disabled={saving} accessibilityRole="button" accessibilityLabel={t("기록 창 닫기")}
          onPress={() => confirmDiscard(onClose)} style={styles.close}>
          <Ionicons name="close" size={24} color={palette.strong} />
        </FeedbackButton>
      </View>
    </View>
  );

  const film = (
    <RecordFilm origin={origin} movie={displayMovie} reading={!!viewed} saved={saved} offers={offers}
      onDetails={onDetails ? openDetails : undefined}
      onToggleWatchlist={!viewed && revision !== null ? () => void store.saveWatchlist(displayMovie, !saved) : undefined} />
  );

  function renderContent() {
    if (revision === null) {
      return (
        <ScrollView contentContainerStyle={[styles.body, styles.stack]}>
          {film}
          <LoadNotice error={snapshot.error} loading={snapshot.loading} refresh={store.refresh}>
            <View style={styles.field}>
              <Text style={styles.section}>{t("나의 기록")}</Text>
              <View style={uiStyles.wrap}>
                <SkeletonBlock style={{ width: 78, height: 26, borderRadius: 14 }} />
                <SkeletonBlock style={{ width: 66, height: 26, borderRadius: 14 }} />
              </View>
              <View style={uiStyles.between}>
                <SkeletonBlock style={{ width: "44%", height: 22 }} />
                <SkeletonBlock style={{ width: "32%", height: 31 }} />
              </View>
              <SkeletonBlock style={{ height: 48, borderRadius: 24 }} />
              <SkeletonBlock style={{ width: "56%", height: 19, marginBottom: 20 }} />
              <View style={styles.actions}>
                {[t("관람일"), t("나의 티어")].map(label => (
                  <View key={label} style={[styles.flex, styles.field]}>
                    <Text style={uiStyles.subheading}>{label}</Text>
                    <SkeletonBlock style={{ height: 46, borderRadius: 14 }} />
                  </View>
                ))}
              </View>
              <Text style={uiStyles.subheading}>{t("기억하고 싶은 이야기")}</Text>
              <SkeletonBlock style={{ height: 110, borderRadius: 14 }} />
            </View>
          </LoadNotice>
        </ScrollView>
      );
    }
    if (!viewed) {
      return (
        // 연습 화면은 기존 기록 없이 빈 칸으로 열고, 안내가 끝나면 입력값을 버린다.
        <RecordEditor key={editor.version + (isPractice ? "-practice" : "")} {...props} movie={displayMovie}
          remembered={editorMemory} remember={setEditorMemory} memoryKey={editor.version + (isPractice ? "-practice" : "")}
          history={isPractice ? [] : history} entry={isPractice || editor.rewatch ? undefined : entry}
          selectEntry={selectEntry} setDirty={isPractice ? ignoreDirty : setDirty}>
          {film}
        </RecordEditor>
      );
    }
    return (
      <>
        <ScrollView key={editor.version} contentContainerStyle={[styles.body, styles.stack]}>
          {film}
          {snapshot.error && <LoadNotice error={snapshot.error} loading={snapshot.loading} refresh={store.refresh} />}
          <RecordView entry={viewed} history={history} onSelect={selectEntry} />
        </ScrollView>
        <View style={[styles.footer, styles.actions]}>
          <View style={styles.flex}>
            <Action secondary label={t("재관람 기록")} disabled={saving} onPress={() => selectEntry(undefined)} />
          </View>
          <View style={styles.flex}>
            <Action label={t("수정하기")} disabled={saving} onPress={() => {
              setEditor({ ...editor, id: viewed.id, editing: true, version: editor.version + 1 });
            }} />
          </View>
        </View>
      </>
    );
  }

  return (
    <Modal visible={!hidden} transparent animationType="slide" onRequestClose={() => confirmDiscard(onClose)}>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.sheet, drag.style]}>
          <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <SafeAreaView edges={["bottom"]} style={styles.fill}>
              {header}
              {renderContent()}
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Animated.View>
        <SafeAreaView pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <GuideOverlay steps={guideStepsOnRecord} />
        </SafeAreaView>
      </View>
      <AlertHost />
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => {
  const palette = recordPalette(colors);
  return StyleSheet.create({
    backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(17,17,17,0.47)" },
    sheet: { height: "88%", backgroundColor: palette.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden" },
    fill: { flex: 1 },
    body: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
    sheetHeader: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 10 },
    grabber: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginTop: -8, marginBottom: 14,
      backgroundColor: colors.background === "#fafafa" ? "#d4d4da" : "#46464f" },
    head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    title: { flex: 1, color: palette.ink, fontSize: 28, fontWeight: "800", letterSpacing: -1, lineHeight: 34 },
    close: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.soft, alignItems: "center", justifyContent: "center" },
    form: { gap: 20 },
    stack: { gap: 18 },
    section: { color: palette.ink, fontSize: 17, fontWeight: "700", paddingBottom: 12 },
    // 마지막 항목도 화면 위쪽까지 올려 설명이 가운데에 오게 한다.
    practiceSpace: { paddingBottom: 460 },
    footer: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 18, backgroundColor: palette.surface },
    submit: { minHeight: 56, borderRadius: 28, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center",
      backgroundColor: palette.ink, elevation: 6 },
    submitLabel: { color: palette.onInk, fontSize: 17, fontWeight: "700", letterSpacing: -0.2 },
    actions: { flexDirection: "row", gap: 16 },
    flex: { flex: 1 },
    record: { gap: 4 },
    tabs: { flexDirection: "row", borderBottomWidth: 1, borderColor: palette.line, marginBottom: 3 },
    tab: { paddingVertical: 13, borderBottomWidth: 2, borderColor: colors.accent, marginBottom: -1,
      color: colors.text, fontSize: 15, fontWeight: "700" },
    ratingHeading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
      gap: 12, marginTop: 20, marginBottom: 4 },
    ratingTitle: { gap: 8, flexShrink: 1 },
    question: { color: palette.ink, fontSize: 18, fontWeight: "800", letterSpacing: -0.6 },
    badges: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 5 },
    badge: { paddingVertical: 4, paddingHorizontal: 11, borderRadius: 13, overflow: "hidden",
      color: palette.badgeText, backgroundColor: palette.badge, fontSize: 13, fontWeight: "700", lineHeight: 18 },
    complete: { color: palette.doneText, backgroundColor: palette.done },
    later: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: "auto" },
    laterLabel: { color: palette.gray, fontSize: 15, fontWeight: "600" },
    disabled: { opacity: 0.42 },
    field: { gap: 8 },
    pair: { flex: 1, gap: 8, minWidth: 0 },
    pairColumn: { gap: 8 },
    fieldLabel: { color: palette.ink, fontSize: 17, fontWeight: "700" },
    selector: { minHeight: 50, borderRadius: 14, backgroundColor: palette.control, paddingHorizontal: 14,
      flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    selected: { flex: 1, color: palette.ink, fontSize: 16, fontWeight: "500" },
    menu: { padding: 6, borderRadius: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, elevation: 4 },
    menuItem: { minHeight: 46, paddingHorizontal: 12, borderRadius: 10, justifyContent: "center" },
    menuLabel: { color: palette.ink, fontSize: 17, fontWeight: "600" },
    menuCurrent: { color: colors.accent },
    review: { minHeight: 126, borderRadius: 14, backgroundColor: palette.control, paddingHorizontal: 14, paddingVertical: 12,
      color: palette.ink, fontSize: 16, fontWeight: "500", lineHeight: 26, textAlignVertical: "top" },
    spoiler: { flex: 1, color: palette.strong, fontSize: 17, fontWeight: "600" },
    themes: { marginTop: 10, paddingTop: 18, borderTopWidth: 2, borderColor: palette.ink },
    themesHeading: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
    themesTitle: { color: palette.ink, fontSize: 20, fontWeight: "800", letterSpacing: -0.6 },
    optional: { color: palette.faint, fontSize: 15, fontWeight: "600" },
    end: { marginLeft: "auto" },
    themesHint: { marginTop: 6, marginBottom: 4, color: palette.subtle, fontSize: 16 },
    themeRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 64, borderBottomWidth: 1, borderColor: palette.line },
    themeName: { flexDirection: "row", alignItems: "center", gap: 6, width: 76 },
    themeLabel: { flex: 1, color: palette.ink, fontSize: 17, fontWeight: "700" },
    themeAdd: { marginLeft: "auto", minHeight: 44, paddingLeft: 12, paddingRight: 2, flexDirection: "row", alignItems: "center", gap: 4 },
    themeAddLabel: { color: palette.subtle, fontSize: 16, fontWeight: "600" },
    themeClear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    // 높이와 글자 크기는 저장 버튼과 같게, 너비는 2:3으로 저장 쪽을 넓게 둔다.
    saveSlot: { flex: 3 },
    deleteRecord: {
      flex: 2, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", minHeight: 56,
      paddingHorizontal: 14, borderRadius: 28, backgroundColor: colors.error + "14",
    },
    deleteLabel: { flexShrink: 1, fontSize: 17, fontWeight: "700", textAlign: "center", color: colors.error },
    date: { color: colors.text, fontSize: 15, fontWeight: "600" },
    previous: { paddingVertical: 8, gap: 4, borderRadius: 10 },
    activeEntry: { backgroundColor: colors.tint, paddingHorizontal: 10 },
  });
});
