import { useAppearance } from "../appearance";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import {
  describePollDue, findLeadingCandidates, findPollWinner, formatPollDeadline, isPastPoll,
  sortPollsByDeadline,
} from "@moviemo/domain";
import type { GroupPoll, GroupPollCandidate } from "@moviemo/types";
import type { GroupControls } from "./groups";
import { describePollVotes, pollDeadline, toggleSelection, type Deadline } from "./model";
import { useAccount } from "./requests";
import { MoviePicker, Watchers } from "./shares";
import { Action, Choices, confirmAction, MovieRow, useSocialStyles } from "./ui";

const deadlines: Record<Deadline, string> = {
  threeDays: "3일 뒤", week: "일주일 뒤", date: "날짜 직접", none: "마감 없음",
};

function VoteVisibility({ isAnonymous }: { isAnonymous: boolean }) {
  const styles = useSocialStyles();
  return (
    <Text style={styles.caption}>
      {isAnonymous
        ? "참여하면 영화별 득표수를 볼 수 있어요. 마감 후에도 투표자의 선택은 공개되지 않아요."
        : "참여하면 서로의 선택을 볼 수 있어요. 마감 후에는 모든 그룹원이 내 선택을 볼 수 있어요."}
    </Text>
  );
}

function CreatePoll({ detail, saving, onSubmit }: GroupControls) {
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const [title, setTitle] = useState("");
  const [isAnonymous, setAnonymous] = useState(false);
  const [allowsMultiple, setAllowsMultiple] = useState(true);
  const [choice, setChoice] = useState<Deadline>("threeDays");
  const [date, setDate] = useState("");
  const closesAt = pollDeadline(choice, date, new Date());

  function submit() {
    if (!title.trim() || closesAt === undefined) return;
    void onSubmit({
      action: "createPoll",
      groupId: detail.group.id,
      title: title.trim(),
      allowsMultiple,
      isAnonymous,
      closesAt,
    });
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>새 투표</Text>
      <TextInput
        accessibilityLabel="투표 제목"
        value={title}
        onChangeText={setTitle}
        placeholder="다음에 볼 영화"
        placeholderTextColor={colors.muted}
        maxLength={60}
        style={styles.field}
      />
      <Text style={styles.label}>마감 날짜</Text>
      <Choices labels={deadlines} selected={choice} onSelect={setChoice} />
      {choice === "date" && (
        <TextInput
          accessibilityLabel="마감 날짜"
          value={date}
          onChangeText={setDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.muted}
          maxLength={10}
          style={styles.field}
        />
      )}
      <Text style={styles.caption}>
        {closesAt === undefined ? "오늘 이후 유효한 날짜를 입력해 주세요." : formatPollDeadline(closesAt)}
      </Text>
      <Text style={styles.label}>투표 공개 범위</Text>
      <Choices
        labels={{ visible: "공개 투표", anonymous: "익명 투표" }}
        selected={isAnonymous ? "anonymous" : "visible"}
        onSelect={visibility => setAnonymous(visibility === "anonymous")}
      />
      <VoteVisibility isAnonymous={isAnonymous} />
      <Action
        label={allowsMultiple ? "✓ 여러 편 선택 가능" : "한 편만 선택 가능"}
        selected={allowsMultiple}
        onPress={() => setAllowsMultiple(!allowsMultiple)}
      />
      <Action
        label="만들고 후보 넣기"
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
        <Text style={styles.note}>이미 함께 본 영화예요. 기존 관람자 명단은 그대로 유지돼요.</Text>
      ) : (
        <Watchers members={detail.members} selected={watcherIds} onSelect={setWatcherIds} disabled={saving} />
      )}
      <Action
        label="함께 본 영화로 기록"
        primary
        disabled={saving}
        onPress={() => confirmAction(
          "함께 봄",
          winner.movie.title + "을 그룹에 기록할까요?",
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

function Ballot({ detail, poll, saving, onSubmit }: BallotProps) {
  const styles = useSocialStyles();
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
    confirmAction("후보 삭제", candidate.movie.title + "에 모인 표도 삭제돼요.", () =>
      onSubmit({ action: "removePollCandidate", groupId, pollId, candidateId: candidate.id }));
  }

  return (
    <>
      <View style={styles.card}>
        <Text style={styles.title}>{poll.title}</Text>
        <Text style={styles.accent}>{poll.isAnonymous ? "익명 투표" : "공개 투표"}</Text>
        <VoteVisibility isAnonymous={poll.isAnonymous} />
        <Text style={styles.caption}>
          {poll.allowsMultiple ? "여러 편 선택" : "한 편 선택"} · {poll.voterCount}명 참여
        </Text>
        <Text style={styles.caption}>{poll.isClosed ? "마감" : formatPollDeadline(poll.closesAt)}</Text>
        {winner && <Text style={styles.accent}>선정작 · {winner.movie.title}</Text>}
        {poll.isClosed && !poll.candidates.length && <Text style={styles.note}>후보 없이 마감했어요.</Text>}
        {poll.isClosed && !winner && leaders.size > 0 && (
          <Text style={styles.note}>
            {poll.canManage ? "최다 득표 후보 중 영화를 골라 주세요." : "투표를 만든 사람이 영화를 고르면 정해져요."}
          </Text>
        )}
        {!!poll.watchedAt && <Text style={styles.note}>함께 본 영화로 기록했어요.</Text>}
        {!poll.isClosed && (
          <>
            <Action label={selecting ? "검색 닫기" : "＋ 후보 추가"} onPress={() => setSelecting(!selecting)} />
            {selecting && poll.isAnonymous && (
              <Text style={styles.caption}>익명 투표에서도 후보를 올린 사람의 이름은 그룹에 보여요.</Text>
            )}
            {selecting && (
              <MoviePicker
                saving={saving}
                excludedIds={poll.candidates.map(candidate => candidate.movie.id)}
                onSelect={movie => onSubmit({ action: "addPollCandidate", groupId, pollId, movie })}
              />
            )}
            {!saved.length && <Text style={styles.caption}>투표하면 결과가 공개돼요.</Text>}
          </>
        )}
      </View>
      {poll.candidates.map(candidate => {
        const checked = selectedIds.has(candidate.id);
        return (
          <View key={candidate.id} style={styles.card}>
            <MovieRow
              movie={candidate.movie}
              onPress={onMovie}
              detail={describePollVotes(candidate, poll.isAnonymous, memberNames)}
            />
            {candidate.isMyVote && <Text style={styles.accent}>내가 투표한 영화</Text>}
            {candidate.addedByName && <Text style={styles.caption}>추천 · {candidate.addedByName}</Text>}
            {!poll.isClosed && (
              <View style={styles.wrap}>
                <Action
                  label={checked ? "✓ 선택됨" : "선택"}
                  disabled={saving || (poll.allowsMultiple && !checked && selected.length >= 100)}
                  selected={checked}
                  onPress={() => setDraft(toggleSelection(selected, candidate.id, poll.allowsMultiple))}
                />
                {candidate.addedById === userId && (
                  <Action label="후보 삭제" disabled={saving} onPress={() => deleteCandidate(candidate)} />
                )}
              </View>
            )}
            {canDecide && leaders.has(candidate) && winner?.id !== candidate.id && (
              <Action
                label="이 영화로 결정"
                disabled={saving}
                onPress={() => onSubmit({ action: "decidePoll", groupId, pollId, candidateId: candidate.id })}
              />
            )}
          </View>
        );
      })}
      {!poll.isClosed && !!poll.candidates.length && (
        <Action
          label={saved.length && !selected.length ? "내 투표 취소" : "투표 저장"}
          primary
          disabled={saving || !changed || selected.length > 100}
          onPress={() => onSubmit({ action: "savePollVotes", groupId, pollId, candidateIds: selected })}
        />
      )}
      {canDecide && leaders.size > 1 && (
        <Action
          label="공동 1위 중 무작위로 뽑기"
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
              label="지금 마감"
              disabled={saving}
              onPress={() => confirmAction("투표 마감", "더 이상 투표를 받지 않아요.", () =>
                onSubmit({ action: "closePoll", groupId, pollId }))}
            />
          )}
          <Action
            label="투표 삭제"
            disabled={saving}
            onPress={() => confirmAction("투표 삭제", "후보와 모든 표가 사라져요.", () =>
              onSubmit({ action: "deletePoll", groupId, pollId }))}
          />
        </View>
      )}
    </>
  );
}

export function GroupPolls(props: GroupControls & { pollId?: string; onOpen: (id?: string) => void }) {
  const styles = useSocialStyles();
  const { detail, pollId, onOpen } = props;
  const [creating, setCreating] = useState(false);
  const selected = detail.polls.find(poll => poll.id === pollId);
  if (selected) {
    return (
      <>
        <Action label="‹ 전체 투표" onPress={() => onOpen()} />
        <Ballot key={selected.id} {...props} poll={selected} />
      </>
    );
  }

  const polls = sortPollsByDeadline(detail.polls).sort((left, right) =>
    Number(isPastPoll(left)) - Number(isPastPoll(right))
  );
  return (
    <>
      <Action label={creating ? "닫기" : "＋ 새 투표"} selected={creating} onPress={() => setCreating(!creating)} />
      {creating && <CreatePoll {...props} />}
      {!polls.length && <Text style={styles.caption}>다음에 볼 영화를 투표로 정해 보세요.</Text>}
      {polls.map(poll => (
        <Pressable
          accessibilityRole="button"
          style={styles.card}
          key={poll.id}
          onPress={() => onOpen(poll.id)}
        >
          <Text style={styles.accent}>
            {poll.isAnonymous ? "익명 투표" : "공개 투표"} · {poll.watchedAt ? "함께 봄" : describePollDue(poll, new Date()).label}
          </Text>
          <Text style={styles.title}>{poll.title}</Text>
          <Text style={styles.caption}>
            후보 {poll.candidates.length}편 · {poll.voterCount}명 참여 · {poll.allowsMultiple ? "복수 선택" : "한 편 선택"}
          </Text>
        </Pressable>
      ))}
    </>
  );
}
