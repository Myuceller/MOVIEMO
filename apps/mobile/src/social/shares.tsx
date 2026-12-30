import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useAppearance } from "../appearance";
import { useState } from "react";
import { FlatList, View } from "react-native";
import { Text, TextInput } from "../typography";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { AppRoutes } from "../navigation";
import { describeWatchers, formatWatchedDate } from "@moviemo/domain";
import type {
  ArchiveMovie, FilmList, FilmListChoice, GroupMember, GroupMovieCategory, GroupShare,
} from "@moviemo/types";
import { MoviePicker as CatalogPicker } from "../catalog";
import { toArchiveMovie } from "../archive/model";
import type { GroupControls } from "./groups";
import { hasWatcherListChanged, sharedListQuery, toggleSelection, watcherPermissions } from "./model";
import { Resource, useAccount } from "./requests";
import { SharedListPlaceholder } from "./placeholders";
import { SafetyActions } from "./safety";
import { Action, Avatar, confirmAction, MovieRow, useSocialStyles } from "./ui";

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

export function Watchers({ members, selected, disabled, onSelect }: {
  disabled: boolean;
  members: GroupMember[];
  selected: string[];
  onSelect: (ids: string[]) => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const viewer = members.find(member => member.id === userId);
  const choices = viewer ? [viewer, ...members.filter(member => member !== viewer)] : members;
  return (
    <>
      <Text style={styles.label}>{t("함께 본 사람 · {count}명", { count: selected.length })}</Text>
      <Text style={styles.caption}>{t("실제로 함께 본 멤버만 골라 주세요. 명단은 그룹에 공개돼요.")}</Text>
      <View style={styles.wrap}>
        {choices.map(member => (
          <Action
            key={member.id}
            label={member.id === userId ? member.name + " " + t("(나)") : member.name}
            disabled={disabled || (selected.length >= 100 && !selected.includes(member.id))}
            selected={selected.includes(member.id)}
            onPress={() => onSelect(toggleSelection(selected, member.id))}
          />
        ))}
      </View>
    </>
  );
}

type ShareProps = GroupControls & { category: GroupMovieCategory | "lists" };

function ShareList({ detail, saving, onSubmit, lists }: GroupControls & { lists: FilmListChoice[] }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [selectedId, setSelectedId] = useState<string>();
  const sharedIds = new Set(detail.shares.map(share => share.listId));
  const availableLists = lists.filter(list => !sharedIds.has(list.id));
  const selectedList = availableLists.find(list => list.id === selectedId);
  if (!availableLists.length) {
    return (
      <Text style={styles.caption}>
        {t("이 그룹에 새로 올릴 리스트가 없어요. ‘친구만 보기’ 또는 ‘전체 공개’ 리스트만 올릴 수 있어요.")}</Text>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.note}>
        {t("〈{group}〉에 올리면 친구가 아닌 멤버와 나중에 들어오는 멤버도 영화별 메모와 이후 수정한 내용을 볼 수 있어요. ‘나만 보기’ 리스트는 올릴 수 없어요.", { group: detail.group.name })}
      </Text>
      {availableLists.map(list => (
        <Action
          key={list.id}
          label={list.title + " · " + t("{count}편", { count: list.itemCount })}
          disabled={saving}
          selected={selectedId === list.id}
          onPress={() => setSelectedId(list.id)}
        />
      ))}
      <Action
        label={t("선택한 리스트 공유하기")}
        primary
        disabled={saving || !selectedList}
        onPress={() => selectedList && confirmAction(
          t("리스트 공유"),
          t("{title}을 {group} 그룹에 공유할까요?", { title: selectedList.title, group: detail.group.name }),
          () => onSubmit({ action: "list", groupId: detail.group.id, listId: selectedList.id, note: "" }),
          "default",
        )}
      />
    </View>
  );
}

function ShareForm({ category, detail, saving, onSubmit }: ShareProps) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const { userId } = useAccount();
  const [watcherIds, setWatcherIds] = useState(() => userId ? [userId] : []);
  const [choicesVersion, setChoicesVersion] = useState(0);
  const [note, setNote] = useState("");
  const groupId = detail.group.id;

  if (category === "lists") {
    return (
      <Resource<FilmListChoice[]> key={choicesVersion} path="/api/lists?view=choices" refreshWhileVisible>
        {lists => (
          <ShareList
            lists={lists}
            detail={detail}
            saving={saving}
            onSubmit={async action => {
              const result = await onSubmit(action);
              // 다른 기기에서 비공개로 바꾼 리스트를 다시 선택하지 않도록 한다.
              if (!result) setChoicesVersion(version => version + 1);
              return result;
            }}
          />
        )}
      </Resource>
    );
  }

  return (
    <View style={styles.card}>
      {category === "watched" && (
        <Watchers disabled={saving} members={detail.members} selected={watcherIds} onSelect={setWatcherIds} />
      )}
      <TextInput
        style={styles.field}
        placeholder={t("친구에게 남길 한마디")}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t("친구에게 남길 한마디")}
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

type WatchedShareProps = GroupControls & { share: GroupShare };

function WatcherEditor({ detail, share, onSubmit, saving }: WatchedShareProps) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  // 편집을 연 시점의 명단과 비교해 다른 사람이 스스로 빠진 기록을 덮어쓰지 않는다.
  const [expectedWatcherIds] = useState(() => share.watchers.map(watcher => watcher.id));
  const [watcherIds, setWatcherIds] = useState(expectedWatcherIds);
  const hasChanged = hasWatcherListChanged(expectedWatcherIds, share.watchers);
  const memberIds = new Set(detail.members.map(member => member.id));
  const formerMembers = share.watchers.filter(watcher => !memberIds.has(watcher.id));
  return (
    <>
      {hasChanged && (
        <Text accessibilityRole="alert" style={styles.note}>
          {t("함께 본 사람이 바뀌었어요. 명단을 닫고 다시 열어 확인해 주세요.")}</Text>
      )}
      <Watchers
        members={[...detail.members, ...formerMembers]}
        selected={watcherIds}
        onSelect={setWatcherIds}
        disabled={saving || hasChanged}
      />
      <Action
        label={t("명단 저장")}
        primary
        disabled={saving || hasChanged}
        onPress={() => onSubmit({
          action: "setShareWatchers",
          groupId: detail.group.id,
          shareId: share.id,
          expectedWatcherIds,
          watcherIds,
        })}
      />
    </>
  );
}

function WatcherDetails(props: WatchedShareProps) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { detail, share, onSubmit, saving } = props;
  const { userId } = useAccount();
  const [open, setOpen] = useState(false);
  const { canEdit, canRemoveSelf } = watcherPermissions(share, userId);

  return (
    <>
      {share.watchers.length > 0 && (
        <View style={styles.row}>
          {share.watchers.slice(0, 5).map(watcher => (
            <Avatar key={watcher.id} name={watcher.name} uri={watcher.avatarUrl} size={30} />
          ))}
          {share.watchers.length > 5 && <Text style={styles.caption}>+{share.watchers.length - 5}</Text>}
        </View>
      )}
      <Action
        label={open ? t("명단 닫기") : describeWatchers(share.watchers, detail.members, t) + "  ›"}
        selected={open}
        onPress={() => setOpen(!open)}
      />
      {open && (canEdit ? <WatcherEditor {...props} /> : (
        <>
          <Text style={styles.label}>{share.watchers.map(watcher => watcher.name).join(", ") || t("함께 본 사람 미등록")}</Text>
          <Text style={styles.caption}>{t("기록을 남긴 {name}님이 명단을 수정할 수 있어요.", { name: share.authorName })}</Text>
          {canRemoveSelf && (
            <Action
              label={t("명단에서 나만 빼기")}
              disabled={saving}
              onPress={() => confirmAction(t("명단에서 나만 빼기"), t("함께 본 사람에서 내 이름을 지울까요?"), () =>
                onSubmit({ action: "removeSelfFromWatchers", groupId: detail.group.id, shareId: share.id }))}
            />
          )}
        </>
      ))}
    </>
  );
}

function SharedList({ groupId, listId, title }: { groupId: string; listId: string; title: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<AppRoutes>>();
  return (
    <Action label={title + "  ›"} onPress={() => navigation.push("Group", { id: groupId, sharedListId: listId })} />
  );
}

export function SharedListDetail({ groupId, listId }: { groupId: string; listId: string }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { onMovie } = useAccount();
  return (
    <View style={styles.page}>
      <Resource<FilmList>
        path={sharedListQuery(groupId, listId)}
        refreshWhileVisible
        revalidateAccess
        placeholder={<SharedListPlaceholder />}
      >
        {list => (
          <>
            <View style={[styles.content, { paddingBottom: 0, gap: 6 }]}>
              <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>{list.title}</Text>
              <Text style={styles.caption}>{list.ownerName} · {t("{count}편", { count: list.items.length })}</Text>
            </View>
            <FlatList
              data={list.items}
              contentContainerStyle={styles.content}
              keyExtractor={item => item.movie.id}
              ListHeaderComponent={list.description ? <Text style={styles.note}>{list.description}</Text> : undefined}
              ListEmptyComponent={<Text style={styles.caption}>{t("아직 영화가 없어요.")}</Text>}
              renderItem={({ item }) => <MovieRow movie={item.movie} detail={item.note} onPress={onMovie} />}
            />
          </>
        )}
      </Resource>
    </View>
  );
}

const addLabels = {
  lists: defineMessage("＋ 리스트 올리기"),
  watched: defineMessage("＋ 영화 추가"),
  recommendation: defineMessage("＋ 영화 추천"),
};

export function GroupShares(props: ShareProps) {
  const { t, locale } = useI18n();
  const styles = useSocialStyles();
  const { userId, onMovie, isMember } = useAccount();
  const { category, detail, saving, onSubmit } = props;
  const canAddShare = category !== "lists" || isMember;
  const [adding, setAdding] = useState(false);
  const shares = detail.shares.filter(share =>
    category === "lists" ? share.listId !== null : share.movieCategory === category
  );
  const groupId = detail.group.id;
  const section = { watched: t("함께 본 영화"), lists: t("리스트"), recommendation: t("추천") }[category];
  function removeShare(share: GroupShare) {
    confirmAction(t("공유 취소"), t("그룹에서 이 항목을 지울까요?"), () =>
      onSubmit({ action: "removeShare", groupId, shareId: share.id }));
  }
  return (
    <>
      <View style={styles.row}>
        <Text style={[styles.title, styles.grow]}>{section} {category === "lists" ? t("{count}개", { count: shares.length }) : t("{count}편", { count: shares.length })}</Text>
        {canAddShare && (
          <Action
            label={adding ? t("닫기") : t(addLabels[category])}
            onPress={() => setAdding(!adding)}
            primary={!adding}
          />
        )}
      </View>
      {canAddShare && adding && <ShareForm {...props} />}
      {!shares.length && <Text style={styles.caption}>{t("아직 공유한 항목이 없어요.")}</Text>}
      {shares.map(share => (
        <View key={share.id} style={styles.card}>
          <Text style={styles.caption}>{share.authorName} · {formatWatchedDate(share.createdAt, new Date(), locale)}</Text>
          {share.movie && <MovieRow movie={share.movie} onPress={onMovie} />}
          {!!share.note && <Text style={styles.note}>{share.note}</Text>}
          {category === "watched" && <WatcherDetails {...props} share={share} />}
          {share.listId && (
            <SharedList groupId={groupId} listId={share.listId} title={share.listTitle || t("공유 리스트")} />
          )}
          <SafetyActions
            name={share.authorName}
            target={{ targetType: "group_post", targetUserId: share.authorId, targetId: share.id }}
          />
          {share.authorId === userId && (
            <Action label={t("공유 취소")} disabled={saving} onPress={() => removeShare(share)} />
          )}
        </View>
      ))}
    </>
  );
}
