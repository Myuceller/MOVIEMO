import { useI18n } from "@moviemo/i18n/client";
import { createThemedStyles, useAppearance } from "../appearance";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { Text, TextInput } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { randomUUID } from "expo-crypto";
import { StatusBar } from "expo-status-bar";
import { loadMovieDetail } from "../movie-data";
import { useGuide } from "../onboarding";
import { ScreenHint } from "../onboarding/screen-hint";
import { useWatchAvailability } from "../movie-detail/movie-watch-availability";
import { personalTiers, themes } from "@moviemo/domain";
import type { ArchiveLog, ArchiveThemeKey, Movie, MovieDetail } from "@moviemo/types";
import type { ArchiveStore } from "./store";
import { Calendar } from "./calendar";
import { accent, Action, Chip, LoadNotice, SkeletonBlock, useUiStyles } from "./components";
import { isSameLog, seoulDate, validViewingDate } from "./model";
import { Rating } from "./rating";
import { RatingComparison } from "./rating-comparison";
import { mergeRecordDraft, recordForSave, viewingHistory, type RecordConflict } from "./record-model";
import { RecordFilm, RecordView } from "./record-view";

interface RecordDialogProps {
  origin: string;
  movie: Movie;
  entryId?: string;
  initialDate?: string;
  store: ArchiveStore;
  snapshot: ReturnType<ArchiveStore["getSnapshot"]>;
  onClose: () => void;
  onDetails?: (movie: Movie) => void;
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

function ViewingFields({ draft, onChange }: { draft: ArchiveLog; onChange: (changes: Partial<ArchiveLog>) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors } = useAppearance();
  const { watchedOn, tier } = draft;
  const today = seoulDate();
  const yesterday = seoulDate(-1);
  const [panel, setPanel] = useState<"date" | "tier" | null>(null);
  const [month, setMonth] = useState((watchedOn || today).slice(0, 7));

  function select(changes: Partial<ArchiveLog>) {
    setPanel(null);
    onChange(changes);
  }

  function field(key: "date" | "tier", label: string, value: string) {
    const expanded = panel === key;
    const icon = key === "date" ? "calendar-outline" : expanded ? "chevron-up" : "chevron-down";
    return (
      <View style={[styles.field, styles.flex]}>
        <Text style={uiStyles.subheading}>{label}</Text>
        <FeedbackButton accessibilityRole="button" accessibilityLabel={label + " " + value}
          accessibilityState={{ expanded }} style={[uiStyles.input, uiStyles.between, styles.selector]}
          onPress={() => {
            if (key === "date") setMonth((watchedOn || today).slice(0, 7));
            setPanel(expanded ? null : key);
          }}>
          <Text style={[styles.date, styles.flex]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
          <Ionicons name={icon} color={expanded ? colors.accentText : colors.text} size={18} />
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
        <>
          <View style={uiStyles.wrap}>
            <Chip label={t("오늘")} selected={watchedOn === today} onPress={() => select({ watchedOn: today })} />
            <Chip label={t("어제")} selected={watchedOn === yesterday} onPress={() => select({ watchedOn: yesterday })} />
            <Chip label={t("기억나지 않음")} selected={!watchedOn} onPress={() => select({ watchedOn: "" })} />
          </View>
          <Calendar month={month} onMonth={setMonth} selected={watchedOn} onDay={day => select({ watchedOn: day })} />
        </>
      )}
      {panel === "tier" && (
        <View style={uiStyles.wrap}>
          <Chip label={t("별점에 따라 자동 분류")} selected={!tier} onPress={() => select({ tier: undefined })} />
          {personalTiers.map(option => (
            <Chip key={option} label={option} selected={option === tier} onPress={() => select({ tier: option })} />
          ))}
        </View>
      )}
    </View>
  );
}

function ScoreFields({ draft, onChange }: { draft: ArchiveLog; onChange: (changes: Partial<ArchiveLog>) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const [expanded, setExpanded] = useState(true);
  function changeScore(key: ArchiveThemeKey, score?: number) {
    const next = { ...draft.themes };
    if (score === undefined) delete next[key];
    else next[key] = score;
    onChange({ themes: next });
  }

  return (
    <View style={styles.field}>
      <FeedbackButton style={uiStyles.between} accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}>
        <Text style={uiStyles.subheading}>{t("장면을 더 자세히")}</Text>
        <Text style={uiStyles.muted}>{t("선택 사항")} {expanded ? "⌃" : "⌄"}</Text>
      </FeedbackButton>
      {expanded && <Text style={uiStyles.muted}>{t("음악, 화면, 이야기, 연출을 따로 평가해요.")}</Text>}
      {expanded && themes.map(({ key, label }) => {
        const score = draft.themes[key];
        return (
          <View key={key}>
            <View style={uiStyles.between}>
              <Text style={styles.themeLabel}>{t(label)}</Text>
              <Chip
                label={score === undefined ? t("＋ 평가 남기기") : t("평가 지우기")}
                onPress={() => changeScore(key, score === undefined ? 4 : undefined)}
              />
            </View>
            {score !== undefined && (
              <Rating inline label={t("{label} 별점", { label: t(label) })} value={score} onChange={rating => changeScore(key, rating)} />
            )}
          </View>
        );
      })}
    </View>
  );
}

interface EditorProps extends RecordDialogProps {
  children: ReactNode;
  history: ArchiveLog[];
  entry?: ArchiveLog;
  selectEntry: (entry: ArchiveLog | undefined) => void;
  setDirty: (dirty: boolean) => void;
  onDismissRecordHint?: () => void;
}

function RecordEditor({
  origin, movie, history, entry, initialDate, store, snapshot, onClose, selectEntry, setDirty, children,
  onDismissRecordHint,
}: EditorProps) {
  const { t } = useI18n();
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors, isDark } = useAppearance();
  const [ratingSelectionFinished, setRatingSelectionFinished] = useState(false);
  // 새로고침이나 저장 재시도에도 새 기록의 ID와 편집을 시작한 시점의 원본은 바뀌지 않는다.
  const [original, setOriginal] = useState(entry);
  const [initial, setInitial] = useState(() => entry ?? makeDraft(movie.id, initialDate ?? seoulDate()));
  const [draft, setDraft] = useState(initial);
  const [deferredRating, setDeferredRating] = useState<number | null>(null);
  const [rateLater, setRateLater] = useState(entry?.rating === null);
  const [adjustingRating, setAdjustingRating] = useState(false);
  const [conflicts, setConflicts] = useState<RecordConflict[]>();
  const [deleted, setDeleted] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const { saving, loading, error } = snapshot;
  const current = history.find(log => log.id === draft.id);
  const hasConflict = !isSameLog(original, current);
  const validDate = validViewingDate(draft.watchedOn, seoulDate());
  const savedEntry = original ?? history[0];
  const hasRating = savedEntry?.rating != null;
  const selectedRating = draft.rating;
  const showSaveHint = !!onDismissRecordHint && ratingSelectionFinished && selectedRating !== null;

  useEffect(() => {
    if (error || hasConflict || conflicts || deleted) scroll.current?.scrollToEnd({ animated: true });
  }, [error, hasConflict, conflicts, deleted]);

  function update(changes: Partial<ArchiveLog>) {
    const next = { ...draft, ...changes };
    setDirty(!isSameLog(initial, next));
    setDraft(next);
  }

  function changeRating(rating: number) {
    update({ rating });
  }

  async function save() {
    const record = recordForSave(draft, original);
    if (await store.saveRecord(movie, record, original)) onClose();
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

  function finishRatingSelection() {
    if (hasConflict || !validDate) {
      onDismissRecordHint?.();
      return;
    }
    setRatingSelectionFinished(true);
  }

  function handleSubmit() {
    onDismissRecordHint?.();
    if (hasConflict) {
      reconcile();
      return;
    }
    void save();
  }

  function submitLabel() {
    if (saving) return t("저장 중…");
    if (hasConflict) return t("최신 기록과 비교하기");
    if (deleted) return t("새 기록으로 저장");
    if (conflicts?.length) return t("작성한 내용으로 수정하기");
    return original ? t("기록 수정하기") : t("나의 장면으로 저장");
  }

  const submitButton = (
    <Action
      label={submitLabel()}
      secondary={showSaveHint && !isDark}
      disabled={saving || loading || (!hasConflict && !validDate)}
      onPress={handleSubmit}
    />
  );

  return (
    <>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        accessibilityElementsHidden={!!onDismissRecordHint}
        importantForAccessibility={onDismissRecordHint ? "no-hide-descendants" : "auto"}
        contentContainerStyle={uiStyles.content}>
        <View pointerEvents={saving ? "none" : "auto"} style={styles.form}>
          {children}
          <View style={styles.field}>
            <Text style={styles.section}>{t("나의 기록")}</Text>
            <View style={uiStyles.wrap}>
              <Text style={[styles.badge, history.length > 0 && styles.complete]}>{history.length ? t("관람 완료") : t("아직 안봄")}</Text>
              <Text style={[styles.badge, hasRating && styles.complete]}>{hasRating ? t("평가 완료") : t("평가 전")}</Text>
            </View>
            <View style={[uiStyles.between, styles.wrapping]}>
              <Text style={uiStyles.subheading}>{t("이 영화, 어땠나요?")}</Text>
              <View style={styles.later}>
                <Text style={uiStyles.muted}>{t("별점은 나중에")}</Text>
                <Switch accessibilityLabel={t("별점은 나중에")} value={rateLater} trackColor={{ true: accent }}
                  onValueChange={next => {
                    if (next) setDeferredRating(draft.rating);
                    setRateLater(next);
                    update({ rating: next ? null : deferredRating });
                  }} />
              </View>
            </View>
            <View pointerEvents={rateLater ? "none" : "auto"} accessibilityElementsHidden={rateLater}
              importantForAccessibility={rateLater ? "no-hide-descendants" : "auto"} style={rateLater && styles.disabled}>
              <Rating label={t("나의 별점")} value={draft.rating} disabled={rateLater}
                onAdjustingChange={setAdjustingRating} onChange={changeRating} />
            </View>
            {draft.rating !== null && (
              <RatingComparison origin={origin} archive={snapshot.archive} overview={snapshot.overview} movieId={movie.id}
                rating={draft.rating} isAdjusting={adjustingRating} />
            )}
          </View>
          <ViewingFields draft={draft} onChange={update} />
          {!validDate && <Text style={uiStyles.error}>{t("오늘까지의 날짜를 골라 주세요.")}</Text>}
          <View style={styles.field}>
            <Text style={uiStyles.subheading}>{t("기억하고 싶은 이야기")}</Text>
            <TextInput
              accessibilityLabel={t("리뷰")}
              multiline
              editable={!saving}
              maxLength={5000}
              value={draft.review}
              onChangeText={review => update({ review })}
              placeholder={t("어떤 장면이 오래 남았나요?")}
              placeholderTextColor={colors.muted}
              style={[uiStyles.input, styles.review]}
            />
            <View style={uiStyles.between}>
              <Text style={uiStyles.muted}>{t("리뷰에 스포일러가 있어요")}</Text>
              <Switch
                accessibilityLabel={t("스포일러 표시")}
                value={draft.spoiler}
                trackColor={{ true: accent }}
                onValueChange={spoiler => update({ spoiler })}
              />
            </View>
          </View>
          <ScoreFields draft={draft} onChange={update} />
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
      {showSaveHint ? (
        <ScreenHint name="save" rating={selectedRating} onClose={onDismissRecordHint}>
          {submitButton}
        </ScreenHint>
      ) : (
        <View style={styles.footer} accessibilityElementsHidden={!!onDismissRecordHint}
          importantForAccessibility={onDismissRecordHint ? "no-hide-descendants" : "auto"}>
          {submitButton}
        </View>
      )}
      {onDismissRecordHint && !showSaveHint && (
        <ScreenHint name="rating" onClose={onDismissRecordHint}>
          <View style={styles.hintRating}>
            <Rating highlighted label={t("나의 별점")} value={draft.rating} onChange={changeRating}
              onSelectEnd={finishRatingSelection} />
          </View>
        </ScreenHint>
      )}
    </>
  );
}

export function RecordDialog(props: RecordDialogProps) {
  const { region, t } = useI18n();
  const uiStyles = useUiStyles();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { origin, movie, snapshot, store, onClose, onDetails } = props;
  const { archive, revision, saving } = snapshot;
  const { pendingHints, dismissHint } = useGuide();
  const offers = useWatchAvailability(origin, movie.source === "tmdb" ? movie.id : undefined);
  const [details, setDetails] = useState<MovieDetail | null>(null);
  const [dirty, setDirty] = useState(false);
  // iOS는 표시 직전의 상태 표시줄 색을 모달에 복사하므로 열린 뒤 안내 색을 적용한다.
  const [isPresented, setPresented] = useState(Platform.OS !== "ios");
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
  const viewed = editor.rewatch || editor.editing || dirty ? undefined : entry;
  const displayMovie = details ?? movie;
  const isNewRecord = editor.rewatch || (!entry && !editor.editing && !editor.id);
  const showRecordHint = pendingHints.rating && revision !== null && isNewRecord && !snapshot.error && !saving;

  function closeRecordHint() {
    dismissHint("rating");
  }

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
    Alert.alert(t("작성한 내용을 버릴까요?"), t("아직 저장하지 않은 내용이 있어요."), [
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

  function openDetails() {
    confirmDiscard(() => {
      onClose();
      onDetails?.(displayMovie);
    });
  }

  const film = (
    <RecordFilm origin={origin} movie={displayMovie} reading={!!viewed} saved={saved} offers={offers}
      onDetails={onDetails ? openDetails : undefined}
      onToggleWatchlist={!viewed && revision !== null ? () => void store.saveWatchlist(displayMovie, !saved) : undefined} />
  );

  function renderContent() {
    if (revision === null) {
      return (
        <ScrollView contentContainerStyle={uiStyles.content}>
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
        <RecordEditor key={editor.version} {...props} movie={displayMovie} history={history}
          entry={editor.rewatch ? undefined : entry} selectEntry={selectEntry} setDirty={setDirty}
          onDismissRecordHint={showRecordHint ? closeRecordHint : undefined}>
          {film}
        </RecordEditor>
      );
    }
    return (
      <>
        <ScrollView key={editor.version} contentContainerStyle={uiStyles.content}>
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
    <Modal visible animationType="slide" presentationStyle="fullScreen" onShow={() => setPresented(true)}
      onRequestClose={showRecordHint ? closeRecordHint : () => confirmDiscard(onClose)}>
      {isPresented && showRecordHint && <StatusBar style="light" />}
      <SafeAreaView style={[uiStyles.page, showRecordHint && styles.dimInsets]}>
        <KeyboardAvoidingView style={uiStyles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[uiStyles.between, styles.header]} accessibilityElementsHidden={showRecordHint}
            importantForAccessibility={showRecordHint ? "no-hide-descendants" : "auto"}>
            <Text style={[uiStyles.heading, styles.flex]} numberOfLines={1}>{viewed ? t("나의 기록") : movie.title}</Text>
            <FeedbackButton
              disabled={saving} accessibilityRole="button" accessibilityLabel={t("기록 창 닫기")}
              onPress={() => confirmDiscard(onClose)} hitSlop={12}
            >
              <Ionicons name="close" size={28} color={colors.text} />
            </FeedbackButton>
          </View>
          {renderContent()}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  dimInsets: { backgroundColor: "#202023" },
  hintRating: { paddingHorizontal: 13, paddingVertical: 6 },
  header: { paddingHorizontal: 20, paddingVertical: 12, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border },
  form: { gap: 20 },
  footer: { paddingVertical: 10, paddingHorizontal: 18, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  actions: { flexDirection: "row", gap: 10 },
  wrapping: { flexWrap: "wrap" },
  flex: { flex: 1 },
  section: { fontSize: 17, fontWeight: "700", paddingBottom: 12, borderBottomWidth: 2, borderColor: colors.text, color: colors.text },
  badge: { fontSize: 13, color: colors.muted, backgroundColor: colors.subtle, borderRadius: 14, overflow: "hidden", paddingVertical: 5, paddingHorizontal: 10 },
  complete: { color: colors.accentText, backgroundColor: colors.tint },
  later: { flexDirection: "row", alignItems: "center", gap: 8 },
  disabled: { opacity: 0.42 },
  field: { gap: 10 },
  selector: { gap: 4, paddingHorizontal: 10 },
  themeLabel: { color: colors.text, fontSize: 15, fontWeight: "600" },
  date: { color: colors.text, fontSize: 15, fontWeight: "600" },
  review: { minHeight: 110, textAlignVertical: "top", lineHeight: 24 },
  previous: { padding: 12, gap: 5, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  activeEntry: { backgroundColor: colors.tint, borderColor: colors.tint },
}));
