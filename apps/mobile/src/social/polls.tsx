import type { Locale, Translator } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useAppearance } from "../appearance";
import { useState } from "react";
import { FlatList, Image, Pressable, View } from "react-native";
import { Text, TextInput } from "../typography";
import {
  describePollDue, findLeadingCandidates, findPollWinner, formatPollDeadline, isPastPoll,
  sortPollsByDeadline,
} from "@moviemo/domain";
import type { ArchiveMovie, GroupPoll, GroupPollCandidate } from "@moviemo/types";
import { Calendar } from "../archive/calendar";
import type { GroupControls } from "./groups";
import {
  availablePollSuggestions, describePollVotes, orderedCandidates, pollDate, pollDeadline, toggleSelection, type Deadline,
} from "./model";
import { needsMyVote, pollStanding } from "./profile-model";
import { useAccount } from "./requests";
import { MoviePicker, Watchers } from "./shares";
import { Action, Choices, confirmAction, MovieRow, useSocialStyles } from "./ui";

function deadlineLabel(closesAt: string | null, locale: Locale, t: Translator) {
  if (!closesAt) return t("만든 사람이 끝낼 때까지");
  if (locale === "ko") return formatPollDeadline(closesAt);
  const date = new Date(closesAt).toLocaleString(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return t("{date} 마감", { date });
}

function VoteVisibility({ isAnonymous }: { isAnonymous: boolean }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  return (
    <Text style={styles.caption}>
      {isAnonymous
        ? t("참여하면 영화별 득표수를 볼 수 있어요. 마감 후에도 투표자의 선택은 공개되지 않아요.")
        : t("참여하면 서로의 선택을 볼 수 있어요. 마감 후에는 모든 그룹원이 내 선택을 볼 수 있어요.")}
    </Text>
  );
}

function CreatePoll({ detail, saving, onSubmit }: GroupControls) {
  const { t, locale } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const [title, setTitle] = useState("");
  const [isAnonymous, setAnonymous] = useState(false);
  const [allowsMultiple, setAllowsMultiple] = useState(true);
  const deadlines: Record<Deadline, string> = {
    threeDays: t("3일 뒤"), week: t("일주일 뒤"), date: t("날짜 직접"), none: t("마감 없음"),
  };
  const [choice, setChoice] = useState<Deadline>("threeDays");
  const [date, setDate] = useState(() => pollDate(7, new Date()));
  const [month, setMonth] = useState(() => date.slice(0, 7));
  const now = new Date();
  const today = pollDate(0, now);
  const closesAt = pollDeadline(choice, date, now);

  function submit() {
    const deadline = pollDeadline(choice, date, new Date());
    if (!title.trim() || deadline === undefined) return;
    void onSubmit({
      action: "createPoll",
      groupId: detail.group.id,
      title: title.trim(),
      allowsMultiple,
      isAnonymous,
      closesAt: deadline,
    });
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t("새 투표")}</Text>
      <TextInput
        accessibilityLabel={t("투표 제목")}
        value={title}
        onChangeText={setTitle}
        placeholder={t("다음에 볼 영화")}
        placeholderTextColor={colors.muted}
        maxLength={60}
        style={styles.field}
      />
      <Text style={styles.label}>{t("마감 날짜")}</Text>
      <Choices labels={deadlines} selected={choice} onSelect={setChoice} />
      {choice === "date" && (
        <>
          <Calendar
            month={month}
            onMonth={setMonth}
            today={today}
            minDate={pollDeadline("date", today, now) ? today : pollDate(1, now)}
            maxDate="9999-12-31"
            selected={date}
            onDay={setDate}
          />
          <TextInput
            accessibilityLabel={t("마감 날짜")}
            value={date}
            onChangeText={text => {
              setDate(text);
              if (pollDeadline("date", text, new Date())) setMonth(text.slice(0, 7));
            }}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.muted}
            maxLength={10}
            style={styles.field}
          />
        </>
      )}
      <Text style={styles.caption}>
        {closesAt === undefined ? t("오늘 이후 유효한 날짜를 입력해 주세요.") : deadlineLabel(closesAt, locale, t)}
      </Text>
      <Text style={styles.label}>{t("투표 공개 범위")}</Text>
      <Choices
        labels={{ visible: t("공개 투표"), anonymous: t("익명 투표") }}
        selected={isAnonymous ? "anonymous" : "visible"}
        onSelect={visibility => setAnonymous(visibility === "anonymous")}
      />
      <VoteVisibility isAnonymous={isAnonymous} />
      <Action
        label={allowsMultiple ? t("✓ 여러 편 선택 가능") : t("한 편만 선택 가능")}
        selected={allowsMultiple}
        onPress={() => setAllowsMultiple(!allowsMultiple)}
      />
      <Action
        label={t("만들고 후보 넣기")}
        primary
        disabled={saving || !title.trim() || closesAt === undefined}
        onPress={submit}
      />
    </View>
  );
}

interface BallotProps extends GroupControls {
  poll: GroupPoll;
}

function RecordWinner({
  detail, poll, saving, onSubmit, winner,
}: BallotProps & { winner: GroupPollCandidate }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const [watcherIds, setWatcherIds] = useState(() => userId ? [userId] : []);
  const hasRecord = detail.shares.some(share =>
    share.movieCategory === "watched" && share.movie?.id === winner.movie.id
  );

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{winner.movie.title}</Text>
      {hasRecord ? (
        <Text style={styles.note}>{t("이미 함께 본 영화예요. 기존 관람자 명단은 그대로 유지돼요.")}</Text>
      ) : (
        <Watchers members={detail.members} selected={watcherIds} onSelect={setWatcherIds} disabled={saving} />
      )}
      <Action
        label={t("함께 본 영화로 기록")}
        primary
        disabled={saving}
        onPress={() => confirmAction(
          t("함께 봄"),
          t("{title}을 그룹에 기록할까요?", { title: winner.movie.title }),
          () => onSubmit({
            action: "markPollWatched",
            groupId: detail.group.id,
            pollId: poll.id,
            watcherIds: hasRecord ? undefined : watcherIds,
          }),
          "default",
        )}
      />
    </View>
  );
}

function CandidatePicker({ detail, poll, saving, onSubmit }: BallotProps) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const suggestions = availablePollSuggestions(detail.shares, poll.candidates);

  function addCandidate(movie: ArchiveMovie) {
    if (!saving) void onSubmit({ action: "addPollCandidate", groupId: detail.group.id, pollId: poll.id, movie });
  }

  return (
    <>
      {suggestions.length > 0 && (
        <>
          <Text style={styles.label}>{t("그룹 추천에서 후보 추가")}</Text>
          <FlatList
            horizontal
            data={suggestions}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={t("{title} 후보로 추가", { title: item.title })}
                style={{ width: 92, gap: 6, alignItems: "center", paddingHorizontal: 4 }}
                onPress={() => addCandidate(item)}
              >
                {item.poster?.startsWith("https://") && (
                  <Image source={{ uri: item.poster }} style={styles.poster} />
                )}
                <Text numberOfLines={2} style={styles.caption}>{item.title}</Text>
                <Text style={styles.accent}>{t("＋ 추가")}</Text>
              </Pressable>
            )}
          />
        </>
      )}
      <MoviePicker
        saving={saving}
        excludedIds={poll.candidates.map(candidate => candidate.movie.id)}
        onSelect={addCandidate}
      />
    </>
  );
}

function Ballot({ detail, poll, saving, onSubmit }: BallotProps) {
  const { t, locale } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const { onMovie, userId } = useAccount();
  const groupId = detail.group.id;
  const pollId = poll.id;
  const [selecting, setSelecting] = useState(!poll.candidates.length);
  const [draft, setDraft] = useState<string[]>();
  const candidateIds = new Set(poll.candidates.map(candidate => candidate.id));
  const saved = poll.candidates.filter(candidate => candidate.isMyVote).map(candidate => candidate.id);
  const selected = draft?.filter(id => candidateIds.has(id)) ?? saved;
  const selectedIds = new Set(selected);
  const changed = saved.length !== selected.length || saved.some(id => !selectedIds.has(id));
  const winner = findPollWinner(poll);
  const leaders = new Set(poll.isClosed ? findLeadingCandidates(poll.candidates) : []);
  const canDecide = poll.canManage && !poll.watchedAt && leaders.size > 0;
  const memberNames = new Map(detail.members.map(member => [member.id, member.name]));

  function deleteCandidate(candidate: GroupPollCandidate) {
    confirmAction(t("후보 삭제"), t("{title}에 모인 표도 삭제돼요.", { title: candidate.movie.title }), () =>
      onSubmit({ action: "removePollCandidate", groupId, pollId, candidateId: candidate.id }));
  }

  return (
    <>
      <View style={styles.card}>
        <Text style={styles.title}>{poll.title}</Text>
        <Text style={styles.accent}>{poll.isAnonymous ? t("익명 투표") : t("공개 투표")}</Text>
        <VoteVisibility isAnonymous={poll.isAnonymous} />
        <Text style={styles.caption}>
          {poll.allowsMultiple ? t("여러 편 선택") : t("한 편 선택")} · {t("{count}명 참여", { count: poll.voterCount })}
        </Text>
        <Text style={styles.caption}>{poll.isClosed ? t("마감했어요") : deadlineLabel(poll.closesAt, locale, t)}</Text>
        {winner && <Text style={styles.accent}>{t("선정작 · {title}", { title: winner.movie.title })}</Text>}
        {poll.isClosed && !poll.candidates.length && <Text style={styles.note}>{t("후보 없이 마감했어요.")}</Text>}
        {poll.isClosed && !winner && leaders.size > 0 && (
          <Text style={styles.note}>
            {poll.canManage ? t("최다 득표 후보 중 영화를 골라 주세요.") : t("투표를 만든 사람이 영화를 고르면 정해져요.")}
          </Text>
        )}
        {!!poll.watchedAt && <Text style={styles.note}>{t("함께 본 영화로 기록했어요.")}</Text>}
        {!poll.isClosed && (
          <>
            <Action label={selecting ? t("후보 추가 닫기") : t("＋ 후보 추가")} onPress={() => setSelecting(!selecting)} />
            {selecting && poll.isAnonymous && (
              <Text style={styles.caption}>{t("익명 투표에서도 후보를 올린 사람의 이름은 그룹에 보여요.")}</Text>
            )}
            {selecting && (
              <CandidatePicker detail={detail} poll={poll} saving={saving} onSubmit={onSubmit} />
            )}
            {!saved.length && <Text style={styles.caption}>{t("투표하면 결과가 공개돼요.")}</Text>}
          </>
        )}
      </View>
      {orderedCandidates(poll.candidates, poll.isClosed).map(candidate => {
        const checked = selectedIds.has(candidate.id);
        return (
          <View key={candidate.id} style={styles.card}>
            <MovieRow
              movie={candidate.movie}
              onPress={onMovie}
              detail={describePollVotes(candidate, poll.isAnonymous, memberNames, t)}
            />
            {poll.isClosed && candidate.voteCount !== null && (
              <View style={{ backgroundColor: colors.subtle, borderRadius: 4, height: 8 }}>
                <View style={{
                  height: 8, borderRadius: 4, backgroundColor: colors.accent,
                  width: `${candidate.voteCount / Math.max(1, poll.voterCount) * 100}%`,
                }} />
              </View>
            )}
            {candidate.isMyVote && <Text style={styles.accent}>{t("내가 투표한 영화")}</Text>}
            {candidate.addedByName && <Text style={styles.caption}>{t("추천 · {name}", { name: candidate.addedByName })}</Text>}
            {!poll.isClosed && (
              <View style={styles.wrap}>
                <Action
                  label={checked ? t("✓ 선택됨") : t("선택하기")}
                  disabled={saving || (poll.allowsMultiple && !checked && selected.length >= 100)}
                  selected={checked}
                  onPress={() => setDraft(toggleSelection(selected, candidate.id, poll.allowsMultiple))}
                />
                {candidate.addedById === userId && (
                  <Action label={t("후보 삭제")} disabled={saving} onPress={() => deleteCandidate(candidate)} />
                )}
              </View>
            )}
            {canDecide && leaders.has(candidate) && winner?.id !== candidate.id && (
              <Action
                label={t("이 영화로 결정")}
                disabled={saving}
                onPress={() => onSubmit({ action: "decidePoll", groupId, pollId, candidateId: candidate.id })}
              />
            )}
          </View>
        );
      })}
      {!poll.isClosed && !!poll.candidates.length && (
        <Action
          label={saved.length && !selected.length ? t("내 투표 취소") : t("투표 저장")}
          primary
          disabled={saving || !changed || selected.length > 100}
          onPress={() => onSubmit({ action: "savePollVotes", groupId, pollId, candidateIds: selected })}
        />
      )}
      {canDecide && leaders.size > 1 && (
        <Action
          label={t("공동 1위 중 무작위로 뽑기")}
          disabled={saving}
          onPress={() => onSubmit({ action: "decidePoll", groupId, pollId, candidateId: null })}
        />
      )}
      {winner && !poll.watchedAt && (
        <RecordWinner
          key={winner.id}
          detail={detail}
          poll={poll}
          winner={winner}
          saving={saving}
          onSubmit={onSubmit}
        />
      )}
      {poll.canManage && (
        <View style={styles.wrap}>
          {!poll.isClosed && (
            <Action
              label={t("지금 마감")}
              disabled={saving}
              onPress={() => confirmAction(t("투표를 마감할까요?"), t("더 이상 투표를 받지 않아요."), () =>
                onSubmit({ action: "closePoll", groupId, pollId }))}
            />
          )}
          <Action
            label={t("투표 삭제")}
            disabled={saving}
            onPress={() => confirmAction(t("투표 삭제"), t("후보와 모든 표가 사라져요."), () =>
              onSubmit({ action: "deletePoll", groupId, pollId }))}
          />
        </View>
      )}
    </>
  );
}

export function GroupPolls(props: GroupControls & { pollId?: string; onOpen: (id?: string) => void }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { detail, pollId, onOpen } = props;
  const [creating, setCreating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const selected = detail.polls.find(poll => poll.id === pollId);
  if (selected) {
    return (
      <>
        <Action label={t("‹ 전체 투표")} onPress={() => onOpen()} />
        <Ballot key={selected.id} {...props} poll={selected} />
      </>
    );
  }

  const current = sortPollsByDeadline(detail.polls.filter(poll => !isPastPoll(poll)));
  const past = detail.polls.filter(isPastPoll);
  const openCount = current.filter(poll => !poll.isClosed).length;
  return (
    <>
      <View style={styles.row}>
        <Text style={[styles.title, styles.grow]}>{t("진행 중 {count}개", { count: openCount })}</Text>
        <Action label={creating ? t("닫기") : t("＋ 새 투표")} primary={!creating} onPress={() => setCreating(!creating)} />
      </View>
      {creating && <CreatePoll {...props} />}
      {!current.length && !creating && <Text style={styles.caption}>{t("같이 볼 영화를 투표로 정해 보세요.")}</Text>}
      {current.map(poll => (
        <PollCard key={poll.id} poll={poll} memberCount={detail.members.length} onOpen={() => onOpen(poll.id)} />
      ))}
      {past.length > 0 && (
        <Action
          label={showHistory ? t("지난 투표 접기") : t("지난 투표 {count}개", { count: past.length }) + " ›"}
          selected={showHistory}
          onPress={() => setShowHistory(!showHistory)}
        />
      )}
      {showHistory && past.map(poll => (
        <Pressable style={styles.card} key={poll.id} accessibilityRole="button" onPress={() => onOpen(poll.id)}>
          <Text style={styles.title}>{poll.title}</Text>
          <Text style={styles.caption}>
            {pollStanding(poll, t)}{poll.watchedAt ? " · " + t("함께 봤어요") : ""}
          </Text>
        </Pressable>
      ))}
    </>
  );
}

function PollCard({ poll, memberCount, onOpen }: { poll: GroupPoll; memberCount: number; onOpen: () => void }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const due = describePollDue(poll, new Date());
  const standing = pollStanding(poll, t);
  let action = needsMyVote(poll) ? t("투표하기") : t("투표 바꾸기");
  if (!poll.candidates.length) action = t("후보 넣기");
  if (poll.isClosed) action = poll.canManage && !findPollWinner(poll) ? t("영화 정하기") : t("결과 보기");

  return (
    <Pressable accessibilityRole="button" style={styles.card} onPress={onOpen}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={styles.title}>{poll.title}</Text>
          <Text style={styles.caption}>
            {poll.isAnonymous ? t("익명 투표") : t("공개 투표")} · {poll.allowsMultiple ? t("복수 선택") : t("한 편 선택")}
          </Text>
        </View>
        <Text style={due.isSoon ? styles.accent : styles.caption}>{t(due.label)}</Text>
      </View>
      <View style={styles.wrap}>
        {poll.candidates.slice(0, 4).map(({ id, movie }) => (
          movie.poster?.startsWith("https://")
            ? <Image key={id} style={styles.poster} source={{ uri: movie.poster }} accessibilityLabel={movie.title} />
            : <Text style={styles.caption} key={id}>{movie.title}</Text>
        ))}
        {poll.candidates.length > 4 && <Text style={styles.caption}>+{poll.candidates.length - 4}</Text>}
        {!poll.candidates.length && <Text style={styles.caption}>{t("아직 후보가 없어요.")}</Text>}
      </View>
      <View style={styles.row}>
        <View style={styles.grow}>
          {!!standing && <Text style={styles.label}>{standing}</Text>}
          <Text style={styles.caption}>{t("{memberCount}명 중 {voters}명 투표", { memberCount, voters: poll.voterCount })}</Text>
        </View>
        <Text style={needsMyVote(poll) ? styles.accent : styles.label}>{action} ›</Text>
      </View>
    </Pressable>
  );
}
