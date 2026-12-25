import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { describeWatchers, formatWatchedDate } from "@moviemo/domain";
import type {
  ArchiveMovie, FilmList, FilmListChoice, GroupMember, GroupMovieCategory, GroupShare,
} from "@moviemo/types";
import { MoviePicker as CatalogPicker } from "../catalog";
import { toArchiveMovie } from "../archive/model";
import type { GroupControls } from "./groups";
import { sharedListQuery, toggleSelection } from "./model";
import { SafetyActions } from "./safety";
import { Resource, useAccount } from "./requests";
import { Action, confirmAction, MovieRow, styles } from "./ui";

export function MoviePicker({ saving, onSelect, excludedIds = [] }: {
  saving: boolean;
  onSelect: (movie: ArchiveMovie) => void;
  excludedIds?: string[];
}) {
  return (
    <View pointerEvents={saving ? "none" : "auto"}>
      <CatalogPicker
        exclude={new Set(excludedIds)}
        onAdd={movie => {
          if (!saving) onSelect(toArchiveMovie(movie, []));
        }}
      />
    </View>
  );
}

export function Watchers({ members, selected, onSelect }: {
  members: GroupMember[];
  selected: string[];
  onSelect: (ids: string[]) => void;
}) {
  return (
    <>
      <Text style={styles.label}>함께 본 사람</Text>
      <Text style={styles.caption}>함께 본 멤버만 선택해 주세요. 명단은 그룹에 공개돼요.</Text>
      <View style={styles.wrap}>
        {members.map(member => (
          <Action
            key={member.id}
            label={member.name}
            selected={selected.includes(member.id)}
            onPress={() => onSelect(toggleSelection(selected, member.id))}
          />
        ))}
      </View>
    </>
  );
}

type ShareProps = GroupControls & { category: GroupMovieCategory | "lists" };

function ShareForm({ category, detail, saving, onSubmit }: ShareProps) {
  const { userId } = useAccount();
  const [watcherIds, setWatcherIds] = useState(() => userId ? [userId] : []);
  const [note, setNote] = useState("");
  const groupId = detail.group.id;

  if (category === "lists") {
    return (
      <View style={styles.card}>
        <Text style={styles.note}>‘나만 보기’ 리스트는 공유할 수 없어요. 친구가 아닌 멤버와 나중에 들어오는 멤버도 영화별 메모와 이후 수정한 내용을 볼 수 있어요.</Text>
        <Resource<FilmListChoice[]> path="/api/lists?view=choices">
          {lists => (
            <>
              {!lists.length && <Text style={styles.caption}>공유 가능한 리스트가 없어요.</Text>}
              {lists.map(list => (
                <Action
                  key={list.id}
                  label={list.title + " · " + list.itemCount + "편 공유"}
                  disabled={saving}
                  onPress={() => confirmAction("리스트 공유", list.title + "을 그룹에 공유할까요?", () =>
                    onSubmit({ action: "list", groupId, listId: list.id, note: "" }))}
                />
              ))}
            </>
          )}
        </Resource>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      {category === "watched" && (
        <Watchers members={detail.members} selected={watcherIds} onSelect={setWatcherIds} />
      )}
      <TextInput
        style={styles.field}
        placeholder="친구에게 남길 한마디"
        placeholderTextColor="#75716d"
        accessibilityLabel="친구에게 남길 한마디"
        value={note}
        onChangeText={setNote}
        maxLength={200}
      />
      <MoviePicker
        saving={saving}
        onSelect={movie => onSubmit({
          action: "movie",
          groupId,
          movie,
          note: note.trim(),
          category,
          watcherIds: category === "watched" ? watcherIds : undefined,
        })}
      />
    </View>
  );
}

function EditWatchers({ detail, share, onSubmit, saving }: GroupControls & { share: GroupShare }) {
  const { userId } = useAccount();
  const [expectedWatcherIds, setExpectedWatcherIds] = useState<string[]>();
  const [watcherIds, setWatcherIds] = useState<string[]>([]);
  const people = new Map([...detail.members, ...share.watchers].map(member => [member.id, member]));
  const groupId = detail.group.id;
  const description = describeWatchers(share.watchers, detail.members);

  if (share.authorId !== userId) {
    return (
      <>
        <Text style={styles.caption}>{description}</Text>
        {share.watchers.some(watcher => watcher.id === userId) && (
          <Action
            label="명단에서 나 빼기" disabled={saving}
            onPress={() => confirmAction("명단에서 나 빼기", "함께 본 사람에서 내 이름을 지울까요?", () =>
              onSubmit({ action: "removeSelfFromWatchers", groupId, shareId: share.id }))}
          />
        )}
      </>
    );
  }

  function toggleEditor() {
    const current = share.watchers.map(watcher => watcher.id);
    setExpectedWatcherIds(expectedWatcherIds ? undefined : current);
    setWatcherIds(current);
  }

  return (
    <>
      <Action label={expectedWatcherIds ? "편집 닫기" : description + "  ›"} onPress={toggleEditor} />
      {expectedWatcherIds && (
        <>
          <Watchers members={[...people.values()]} selected={watcherIds} onSelect={setWatcherIds} />
          <Action
            label="저장"
            primary
            disabled={saving}
            onPress={() => onSubmit({
              action: "setShareWatchers", groupId, shareId: share.id, expectedWatcherIds, watcherIds,
            })}
          />
        </>
      )}
    </>
  );
}

function SharedList({ groupId, listId, title }: { groupId: string; listId: string; title: string }) {
  const { onMovie } = useAccount();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Action label={open ? "리스트 닫기" : title + "  ›"} selected={open} onPress={() => setOpen(!open)} />
      {open && (
        <Resource<FilmList> path={sharedListQuery(groupId, listId)}>
          {list => (
            <>
              {!!list.description && <Text style={styles.note}>{list.description}</Text>}
              {!list.items.length && <Text style={styles.caption}>아직 영화가 없어요.</Text>}
              {list.items.map(({ movie, note }) => (
                <MovieRow key={movie.id} movie={movie} detail={note} onPress={onMovie} />
              ))}
            </>
          )}
        </Resource>
      )}
    </>
  );
}

const addLabels = {
  lists: "＋ 리스트 올리기",
  watched: "＋ 함께 본 영화 추가",
  recommendation: "＋ 영화 추천",
};

export function GroupShares(props: ShareProps) {
  const { userId, onMovie } = useAccount();
  const { category, detail, saving, onSubmit } = props;
  const [adding, setAdding] = useState(false);
  const shares = detail.shares.filter(share =>
    category === "lists" ? share.listId !== null : share.movieCategory === category
  );
  const groupId = detail.group.id;
  function removeShare(share: GroupShare) {
    confirmAction("공유 취소", "그룹에서 이 항목을 지울까요?", () =>
      onSubmit({ action: "removeShare", groupId, shareId: share.id }));
  }
  return (
    <>
      <Action
        label={adding ? "닫기" : addLabels[category]}
        onPress={() => setAdding(!adding)}
        selected={adding}
      />
      {adding && <ShareForm {...props} />}
      {!shares.length && <Text style={styles.caption}>아직 공유한 항목이 없어요.</Text>}
      {shares.map(share => (
        <View key={share.id} style={styles.card}>
          <Text style={styles.caption}>{share.authorName} · {formatWatchedDate(share.createdAt)}</Text>
          {share.movie && <MovieRow movie={share.movie} onPress={onMovie} />}
          {!!share.note && <Text style={styles.note}>{share.note}</Text>}
          {category === "watched" && <EditWatchers {...props} share={share} />}
          {share.listId && (
            <SharedList groupId={groupId} listId={share.listId} title={share.listTitle || "공유 리스트"} />
          )}
          <SafetyActions
            name={share.authorName}
            target={{ targetType: "group_post", targetUserId: share.authorId, targetId: share.id }}
          />
          {share.authorId === userId && (
            <Action label="공유 취소" disabled={saving} onPress={() => removeShare(share)} />
          )}
        </View>
      ))}
    </>
  );
}
