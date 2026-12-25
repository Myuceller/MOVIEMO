import { createThemedStyles, useAppearance } from "../appearance";
import { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { randomUUID } from "expo-crypto";
import { fetchMovieDetail } from "@moviemo/api-client";
import { personalTiers, themes } from "@moviemo/domain";
import type { ArchiveLog, ArchiveThemeKey, Movie, MovieDetail } from "@moviemo/types";
import type { ArchiveStore } from "./store";
import { Calendar } from "./calendar";
import { accent, Action, Chip, LoadNotice, Poster, useUiStyles } from "./components";
import { isSameLog, seoulDate, validViewingDate } from "./model";
import { Rating } from "./rating";
import { RatingComparison } from "./rating-comparison";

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
    createdAt: new Date().toISOString(),
    watchedOn: date,
    review: "",
    rating: null,
    themes: {},
    spoiler: false,
  };
}

function ViewingDay({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors } = useAppearance();
  const today = seoulDate();
  const [month, setMonth] = useState<string | null>(null);
  const yesterday = seoulDate(-1);
  function select(day: string) {
    setMonth(null);
    onChange(day);
  }

  return (
    <View style={styles.field}>
      <Text style={uiStyles.subheading}>관람일</Text>
      <View style={uiStyles.wrap}>
        <Chip label="오늘" selected={value === today} onPress={() => select(today)} />
        <Chip label="어제" selected={value === yesterday} onPress={() => select(yesterday)} />
        <Chip label="기억나지 않음" selected={!value} onPress={() => select("")} />
      </View>
      <Pressable
        accessibilityRole="button" accessibilityLabel="관람 날짜 선택" accessibilityState={{ expanded: !!month }}
        style={[uiStyles.input, uiStyles.between]}
        onPress={() => setMonth(month ? null : (value || today).slice(0, 7))}
      >
        <Text style={styles.date}>{value || "날짜 직접 선택"}</Text>
        <Ionicons name="calendar-outline" color={colors.text} size={18} />
      </Pressable>
      {month && <Calendar month={month} onMonth={setMonth} selected={value} onDay={select} />}
    </View>
  );
}

function ScoreFields({ draft, onChange }: { draft: ArchiveLog; onChange: (changes: Partial<ArchiveLog>) => void }) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  function changeScore(key: ArchiveThemeKey, score?: number) {
    const next = { ...draft.themes };
    if (score === undefined) delete next[key];
    else next[key] = score;
    onChange({ themes: next });
  }

  return (
    <View style={styles.field}>
      <Text style={uiStyles.subheading}>장면을 더 자세히</Text>
      {themes.map(({ key, label }) => {
        const score = draft.themes[key];
        return (
          <View key={key}>
            <View style={uiStyles.between}>
              <Text style={styles.themeLabel}>{label}</Text>
              <Chip
                label={score === undefined ? "＋ 평가 남기기" : "평가 지우기"}
                onPress={() => changeScore(key, score === undefined ? 4 : undefined)}
              />
            </View>
            {score !== undefined && (
              <Rating label={label + " 별점"} value={score} onChange={rating => changeScore(key, rating)} />
            )}
          </View>
        );
      })}
    </View>
  );
}

interface EditorProps extends RecordDialogProps {
  history: ArchiveLog[];
  entry?: ArchiveLog;
  selectEntry: (entry: ArchiveLog | undefined) => void;
  setDirty: (dirty: boolean) => void;
}

function RecordEditor({
  origin, movie, history, entry, initialDate, store, snapshot, onClose, selectEntry, setDirty,
}: EditorProps) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors } = useAppearance();
  // 새로고침이나 저장 재시도에도 새 기록의 ID와 편집을 시작한 시점의 원본은 바뀌지 않는다.
  const [original] = useState(entry);
  const [initial] = useState(() => entry ?? makeDraft(movie.id, initialDate ?? seoulDate()));
  const [draft, setDraft] = useState(initial);
  const { saving, loading, error } = snapshot;
  const current = history.find(log => log.id === draft.id);
  const hasConflict = !isSameLog(original, current);
  const validDate = validViewingDate(draft.watchedOn, seoulDate());

  function update(changes: Partial<ArchiveLog>) {
    const next = { ...draft, ...changes };
    setDirty(!isSameLog(initial, next));
    setDraft(next);
  }

  async function save() {
    if (await store.saveRecord(movie, draft, original)) onClose();
  }

  return (
    <>
      <View style={styles.field}>
        <View style={uiStyles.between}>
          <Text style={uiStyles.subheading}>이 영화, 어땠나요?</Text>
          <Chip label="미평가" selected={draft.rating === null} onPress={() => update({ rating: null })} />
        </View>
        <Rating label="나의 별점" value={draft.rating} onChange={rating => update({ rating })} />
        {draft.rating !== null && (
          <RatingComparison origin={origin} archive={snapshot.archive} movieId={movie.id} rating={draft.rating} />
        )}
      </View>
      <ViewingDay value={draft.watchedOn} onChange={watchedOn => update({ watchedOn })} />
      {!validDate && <Text style={uiStyles.error}>오늘까지의 날짜를 골라 주세요.</Text>}
      <View style={styles.field}>
        <Text style={uiStyles.subheading}>나의 티어</Text>
        <View style={uiStyles.wrap}>
          <Chip label="자동 분류" selected={!draft.tier} onPress={() => update({ tier: undefined })} />
          {personalTiers.map(tier => (
            <Chip key={tier} label={tier} selected={tier === draft.tier} onPress={() => update({ tier })} />
          ))}
        </View>
      </View>
      <View style={styles.field}>
        <Text style={uiStyles.subheading}>기억하고 싶은 이야기</Text>
        <TextInput
          accessibilityLabel="리뷰"
          multiline
          editable={!saving}
          maxLength={5000}
          value={draft.review}
          onChangeText={review => update({ review })}
          placeholder="어떤 장면이 오래 남았나요?"
          placeholderTextColor={colors.muted}
          style={[uiStyles.input, styles.review]}
        />
        <View style={uiStyles.between}>
          <Text style={uiStyles.muted}>리뷰에 스포일러가 있어요</Text>
          <Switch
            accessibilityLabel="스포일러 표시"
            value={draft.spoiler}
            trackColor={{ true: accent }}
            onValueChange={spoiler => update({ spoiler })}
          />
        </View>
      </View>
      <ScoreFields draft={draft} onChange={update} />
      {history.length > 0 && (
        <View style={styles.field}>
          <Text style={uiStyles.subheading}>이 영화와의 기록 · {history.length}회</Text>
          {history.map(log => (
            <Pressable
              key={log.id}
              accessibilityRole="button"
              accessibilityState={{ selected: log.id === original?.id }}
              onPress={() => selectEntry(log)}
              style={[styles.previous, log.id === original?.id && styles.activeEntry]}
            >
              <View style={uiStyles.between}>
                <Text style={styles.date}>{log.watchedOn || "관람일 미정"}</Text>
                <Text style={styles.date}>{log.rating == null ? "미평가" : "★ " + log.rating.toFixed(1)}</Text>
              </View>
              {!!log.review && <Text style={uiStyles.muted} numberOfLines={1}>{log.spoiler ? "스포일러 포함" : log.review}</Text>}
            </Pressable>
          ))}
          {original && <Action secondary label="＋ 재관람 기록 추가" onPress={() => selectEntry(undefined)} />}
        </View>
      )}
      {(error || loading) && <LoadNotice error={error} refresh={store.refresh} loading={loading} />}
      {hasConflict && (
        <View style={styles.field}>
          <Text accessibilityRole="alert" style={uiStyles.error}>저장된 기록이 바뀌었어요. 최신 내용을 확인해 주세요.</Text>
          <Action secondary label="저장된 내용으로 다시 열기" onPress={() => selectEntry(current)} />
        </View>
      )}
      <Action
        label={saving ? "저장 중…" : (original ? "기록 수정하기" : "나의 장면으로 저장")}
        disabled={saving || loading || hasConflict || !validDate}
        onPress={() => void save()}
      />
    </>
  );
}

export function RecordDialog(props: RecordDialogProps) {
  const uiStyles = useUiStyles();
  const styles = useStyles();
  const { colors } = useAppearance();
  const { origin, movie, snapshot, store, onClose, onDetails } = props;
  const { archive, revision, saving } = snapshot;
  const [details, setDetails] = useState<MovieDetail | null>(null);
  const [dirty, setDirty] = useState(false);
  const [editor, setEditor] = useState({
    id: props.entryId,
    rewatch: props.initialDate !== undefined,
    version: 0,
  });
  const saved = archive.watchlist.includes(movie.id);
  const history = archive.logs
    .filter(log => log.movieId === movie.id)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const entry = editor.id ? history.find(log => log.id === editor.id) : history[0];
  const displayMovie = details ?? movie;

  useEffect(() => {
    if (movie.source !== "tmdb" || ("director" in movie && (!("detailLoaded" in movie) || movie.detailLoaded))) return;
    const controller = new AbortController();
    // 상세 API가 일시적으로 실패해도 이미 받은 영화 정보로 기록할 수 있다.
    void fetchMovieDetail({ baseUrl: origin, id: movie.id, signal: controller.signal }).then(result => {
      if (!controller.signal.aborted && result.id === movie.id) setDetails(result);
    }).catch(() => {});
    return () => controller.abort();
  }, [origin, movie]);

  function confirmDiscard(next: () => void) {
    if (saving) return;
    if (!dirty) return next();
    Alert.alert("작성한 내용을 버릴까요?", "아직 저장하지 않은 내용이 있어요.", [
      { text: "계속 작성", style: "cancel" },
      { text: "버리기", style: "destructive", onPress: next },
    ]);
  }

  function selectEntry(log?: ArchiveLog) {
    confirmDiscard(() => {
      setDirty(false);
      setEditor({ id: log?.id, rewatch: !log, version: editor.version + 1 });
    });
  }

  function openDetails() {
    confirmDiscard(() => {
      onClose();
      onDetails?.(displayMovie);
    });
  }

  return (
    <Modal visible animationType="slide" onRequestClose={() => confirmDiscard(onClose)} presentationStyle="fullScreen">
      <SafeAreaView style={uiStyles.page}>
        <KeyboardAvoidingView style={uiStyles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[uiStyles.between, styles.header]}>
            <Text style={uiStyles.heading}>나의 기록</Text>
            <Pressable
              disabled={saving} accessibilityRole="button" accessibilityLabel="기록 창 닫기"
              onPress={() => confirmDiscard(onClose)} hitSlop={12}
            >
              <Ionicons name="close" size={28} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView
            key={editor.version} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            contentContainerStyle={uiStyles.content}
          >
            <View pointerEvents={saving ? "none" : "auto"} style={styles.form}>
              <View style={styles.summary}>
                <Poster movie={movie} origin={origin} style={styles.poster} />
                <View style={styles.facts}>
                  <Text style={uiStyles.heading}>{movie.title}</Text>
                  <Text style={uiStyles.muted}>{[movie.year, ...movie.genres].filter(Boolean).join(" · ")}</Text>
                  <View style={uiStyles.wrap}>
                    {revision !== null && (
                      <Chip
                        label={saved ? "✓ 찜 해제" : "＋ 찜하기"}
                        selected={saved}
                        onPress={() => void store.saveWatchlist(displayMovie, !saved)}
                      />
                    )}
                    {onDetails && movie.source === "tmdb" && <Chip label="상세 보기" onPress={openDetails} />}
                  </View>
                </View>
              </View>
              {snapshot.error && revision !== null && (
                <LoadNotice error={snapshot.error} loading={snapshot.loading} refresh={store.refresh} />
              )}
              {revision === null
                ? <LoadNotice error={snapshot.error} loading={snapshot.loading} refresh={store.refresh} />
                : (
                  <RecordEditor
                    {...props}
                    movie={displayMovie}
                    history={history}
                    entry={editor.rewatch ? undefined : entry}
                    selectEntry={selectEntry}
                    setDirty={setDirty}
                  />
                )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = createThemedStyles(colors => StyleSheet.create({
  header: { paddingHorizontal: 20, paddingVertical: 12, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border },
  form: { gap: 24 },
  summary: { flexDirection: "row", gap: 16, alignItems: "center" },
  poster: { width: 92, borderRadius: 12 },
  facts: { flex: 1, gap: 9 },
  field: { gap: 10 },
  themeLabel: { color: colors.text, fontSize: 15, fontWeight: "600" },
  date: { color: colors.text, fontSize: 15, fontWeight: "600" },
  review: { minHeight: 110, textAlignVertical: "top", lineHeight: 24 },
  previous: { padding: 12, gap: 5, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  activeEntry: { backgroundColor: colors.tint, borderColor: colors.tint },
}));
