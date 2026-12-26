import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import {
  describePollDue, findLeadingCandidates, findPollWinner, formatPollDeadline, isPastPoll,
  sortPollsByDeadline,
} from "@moviemo/domain";
import type { GroupPoll, GroupPollCandidate } from "@moviemo/types";
import type { GroupControls } from "./groups";
import { pollDeadline, toggleSelection, type Deadline } from "./model";
import { useAccount } from "./requests";
import { MoviePicker, Watchers } from "./shares";
import { Action, Choices, confirmAction, MovieRow, styles } from "./ui";

const deadlines: Record<Deadline, string> = {
  threeDays: "3일 뒤", week: "일주일 뒤", date: "날짜 직접", none: "마감 없음",
};

function CreatePoll({ detail, saving, onSubmit }: GroupControls) {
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
        placeholderTextColor="#75716d"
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
          placeholderTextColor="#75716d"
          maxLength={10}
          style={styles.field}
        />
      )}
      <Text style={styles.caption}>
        {closesAt === undefined ? "오늘 이후 유효한 날짜를 입력해 주세요." : formatPollDeadline(closesAt)}
      </Text>
      <Action
        label={allowsMultiple ? "✓ 여러 편 선택 가능" : "한 편만 선택 가능"}
        selected={allowsMultiple}
        onPress={() => setAllowsMultiple(!allowsMultiple)}
      />
      <Action
        label={isAnonymous ? "익명 투표 · 개표 후에도 이름 숨김" : "기명 투표 · 개표 후 이름 공개"}
        selected={isAnonymous}
        onPress={() => setAnonymous(!isAnonymous)}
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

function Ballot({ detail, poll, saving, onSubmit }: BallotProps) {
  const { onMovie, userId } = useAccount();
  const groupId = detail.group.id;
  const pollId = poll.id;
  const [watcherIds, setWatcherIds] = useState(() => userId ? [userId] : []);
  const [selecting, setSelecting] = useState(!poll.candidates.length);
  const saved = poll.candidates.filter(candidate => candidate.isMyVote).map(candidate => candidate.id);
  const [draft, setDraft] = useState<string[]>();
  const selected = draft?.filter(id => poll.candidates.some(candidate => candidate.id === id)) ?? saved;
  const changed = saved.length !== selected.length || saved.some(id => !selected.includes(id));
  const winner = findPollWinner(poll);
  const leaders = findLeadingCandidates(poll.candidates);
  const canDecide = poll.isClosed && poll.canManage && !poll.watchedAt && leaders.length > 0;
  const memberNames = new Map(detail.members.map(member => [member.id, member.name]));

  function describeVotes(candidate: GroupPollCandidate) {
    if (candidate.voteCount === null) return undefined;
    const visibleIds = poll.isAnonymous ? [] : candidate.voterIds ?? [];
    const voters = visibleIds.map(id => memberNames.get(id)).filter(Boolean);
    return [candidate.voteCount + "표", ...voters].join(" · ");
  }

  function deleteCandidate(candidate: GroupPollCandidate) {
    confirmAction("후보 삭제", candidate.movie.title + "에 모인 표도 삭제돼요.", () =>
      onSubmit({ action: "removePollCandidate", groupId, pollId, candidateId: candidate.id }));
  }

  return (
    <>
      <View style={styles.card}>
        <Text style={styles.title}>{poll.title}</Text>
        <Text style={styles.caption}>
          {poll.isAnonymous ? "익명 투표" : "기명 투표"} · {poll.allowsMultiple ? "여러 편 선택" : "한 편 선택"} · {poll.voterCount}명 참여
        </Text>
        <Text style={styles.caption}>{poll.isClosed ? "마감" : formatPollDeadline(poll.closesAt)}</Text>
        {winner && <Text style={styles.accent}>선정작 · {winner.movie.title}</Text>}
        {!!poll.watchedAt && <Text style={styles.note}>함께 본 영화로 기록했어요.</Text>}
        {!poll.isClosed && (
          <>
            <Action label={selecting ? "검색 닫기" : "＋ 후보 추가"} onPress={() => setSelecting(!selecting)} />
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
        const checked = selected.includes(candidate.id);
        return (
          <View key={candidate.id} style={styles.card}>
            <MovieRow movie={candidate.movie} onPress={onMovie} detail={describeVotes(candidate)} />
            {candidate.addedByName && <Text style={styles.caption}>추천 · {candidate.addedByName}</Text>}
            {!poll.isClosed && (
              <View style={styles.wrap}>
                <Action
                  label={checked ? "✓ 선택됨" : "선택"}
                  disabled={saving}
                  selected={checked}
                  onPress={() => setDraft(toggleSelection(selected, candidate.id, poll.allowsMultiple))}
                />
                {candidate.addedById === userId && (
                  <Action label="후보 삭제" disabled={saving} onPress={() => deleteCandidate(candidate)} />
                )}
              </View>
            )}
            {canDecide && leaders.includes(candidate) && winner?.id !== candidate.id && (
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
      {canDecide && leaders.length > 1 && (
        <Action
          label="공동 1위 중 무작위로 뽑기"
          disabled={saving}
          onPress={() => onSubmit({ action: "decidePoll", groupId, pollId, candidateId: null })}
        />
      )}
      {winner && !poll.watchedAt && (
        <View style={styles.card}>
          <Watchers members={detail.members} selected={watcherIds} onSelect={setWatcherIds} />
          <Action
            label="함께 본 영화로 기록"
            primary
            disabled={saving}
            onPress={() => confirmAction("함께 봄", winner.movie.title + "을 그룹에 기록할까요?", () =>
              onSubmit({ action: "markPollWatched", groupId, pollId, watcherIds }))}
          />
        </View>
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
  const { detail, pollId, onOpen } = props;
  const [creating, setCreating] = useState(false);
  const selected = detail.polls.find(poll => poll.id === pollId);
  const polls = sortPollsByDeadline(detail.polls).sort((left, right) =>
    Number(isPastPoll(left)) - Number(isPastPoll(right))
  );
  if (selected) {
    return (
      <>
        <Action label="‹ 전체 투표" onPress={() => onOpen()} />
        <Ballot key={selected.id} {...props} poll={selected} />
      </>
    );
  }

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
          <Text style={styles.accent}>{poll.watchedAt ? "함께 봄" : describePollDue(poll, new Date()).label}</Text>
          <Text style={styles.title}>{poll.title}</Text>
          <Text style={styles.caption}>
            후보 {poll.candidates.length}편 · {poll.voterCount}명 참여 · {poll.allowsMultiple ? "복수 선택" : "한 편 선택"}
          </Text>
        </Pressable>
      ))}
    </>
  );
}
