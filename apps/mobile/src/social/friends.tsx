import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { findAchievement, formatWatchedDate } from "@moviemo/domain";
import type {
  FriendshipAction, PublicSocial, SocialCollection, SocialList, SocialProfile, SocialRecord, SocialTab,
} from "@moviemo/types";
import { friendshipActions, publicQuery, readSharedCollection, socialQuery } from "./model";
import { SafetyActions } from "./safety";
import { Resource, useAccount, useMutation } from "./requests";
import { Action, Avatar, Choices, confirmAction, MovieRow, Pager, SearchField, styles } from "./ui";

type OpenProfile = (id: string) => void;

function Review({ record, onProfile }: { record: SocialRecord; onProfile?: OpenProfile }) {
  const { onMovie } = useAccount();
  const [revealed, setRevealed] = useState(!record.spoiler);
  return (
    <View style={styles.card}>
      {onProfile && (
        <Pressable style={styles.row} accessibilityRole="button" onPress={() => onProfile(record.userId)}>
          <Avatar name={record.displayName} uri={record.avatarUrl} />
          <View style={styles.grow}>
            <Text style={styles.label}>{record.displayName}</Text>
            <Text style={styles.caption}>{findAchievement(record.equippedTitle).title}</Text>
          </View>
          <Text style={styles.caption}>{formatWatchedDate(record.createdAt)}</Text>
        </Pressable>
      )}
      <MovieRow
        movie={record.movie}
        detail={record.rating === null ? undefined : "★ " + record.rating.toFixed(1)}
        onPress={onMovie}
      />
      {!!record.review && (
        revealed
          ? <Text style={styles.note}>{record.review}</Text>
          : <Action label="스포일러 포함 · 감상 보기" onPress={() => setRevealed(true)} />
      )}
      <SafetyActions
        name={record.displayName}
        target={{ targetType: "review", targetUserId: record.userId, targetId: record.id }}
      />
    </View>
  );
}

const actionLabels: Record<FriendshipAction, string> = {
  request: "친구 신청", accept: "수락", decline: "거절", cancel: "신청 취소", remove: "친구 끊기",
};

function FriendCard({ person, onChange, onProfile }: {
  person: SocialProfile;
  onChange: () => void;
  onProfile?: OpenProfile;
}) {
  const { save, saving } = useMutation();
  const { userId } = useAccount();
  async function modifyFriendship(action: FriendshipAction) {
    if (await save("/api/social", "PUT", { userId: person.id, action })) onChange();
  }
  function handleAction(action: FriendshipAction) {
    if (action === "remove") {
      confirmAction("친구 끊기", person.displayName + "님과 친구를 끊을까요?", () => modifyFriendship(action));
      return;
    }
    void modifyFriendship(action);
  }
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole={onProfile ? "button" : undefined}
        onPress={onProfile && (() => onProfile(person.id))}
        style={styles.row}
      >
        <Avatar name={person.displayName} uri={person.avatarUrl} />
        <View style={styles.grow}>
          <Text style={styles.title}>{person.displayName}</Text>
          <Text style={styles.caption}>
            {findAchievement(person.equippedTitle).title} · 친구 {person.friendCount}명
          </Text>
        </View>
        {onProfile && <Text style={styles.title}>›</Text>}
      </Pressable>
      <Text style={styles.caption}>
        {person.canViewCollection
          ? "평가 " + (person.ratedCount ?? 0) + "편 · 감상 " + (person.reviewCount ?? 0) + "개"
          : "이 계정의 관람 기록은 공개되지 않았어요."}
      </Text>
      {userId !== person.id && (
        <View style={styles.wrap}>
          {friendshipActions[person.friendship].map(action => (
            <Action
              key={action}
              label={actionLabels[action]}
              disabled={saving}
              primary={action === "request" || action === "accept"}
              onPress={() => handleAction(action)}
            />
          ))}
        </View>
      )}
      <SafetyActions name={person.displayName} target={{ targetType: "profile", targetUserId: person.id }} />
    </View>
  );
}

export function MemberProfile({ id, onChange }: { id: string; onChange: () => void }) {
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ profile: id, page: String(page) });
  return (
    <Resource<SocialCollection> path={"/api/social?" + params}>
      {collection => (
        <>
          <FriendCard person={collection.profile} onChange={onChange} />
          {collection.records.map(record => <Review key={record.id} record={record} />)}
          {collection.profile.canViewCollection && !collection.records.length && (
            <Text style={styles.caption}>아직 기록한 영화가 없어요.</Text>
          )}
          <Pager page={page} hasNext={collection.hasNext} onPage={setPage} />
        </>
      )}
    </Resource>
  );
}

function SharedLinkEntry() {
  const { origin, onOpenList, onOpenTier } = useAccount();
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const collection = readSharedCollection(value, origin);
  function openCollection() {
    if (!collection) return;
    if (collection.kind === "lists") onOpenList(collection.id);
    else onOpenTier(collection.id);
  }

  return (
    <>
      <Action label="리스트 · 티어표 공유 링크" selected={open} onPress={() => setOpen(!open)} />
      {open && (
        <View style={styles.card}>
          <TextInput
            style={styles.field}
            accessibilityLabel="공유 링크"
            placeholder="받은 주소 붙여넣기"
            placeholderTextColor="#75716d"
            autoCorrect={false}
            autoCapitalize="none"
            keyboardType="url"
            value={value}
            maxLength={2048}
            onChangeText={setValue}
            onSubmitEditing={openCollection}
          />
          {!!value.trim() && !collection && (
            <Text style={styles.caption}>현재 연결된 {origin}의 공유 링크를 넣어 주세요.</Text>
          )}
          <Action label="열기" primary disabled={!collection} onPress={openCollection} />
        </View>
      )}
    </>
  );
}

type CommunityProps =
  | { profileId: string; onProfile?: never }
  | { profileId?: never; onProfile: OpenProfile };

export function Community({ onProfile, profileId }: CommunityProps) {
  const { userId } = useAccount();
  const [query, setQuery] = useState("");
  const [cursors, setCursors] = useState<string[]>([]);
  function search(text: string) {
    setCursors([]);
    setQuery(text);
  }
  return (
    <>
      {!profileId && <SharedLinkEntry />}
      {userId && !profileId && <SearchField placeholder="공개 프로필 검색" onSearch={search} />}
      <Resource<PublicSocial> path={publicQuery(query, profileId, cursors.at(-1))}>
        {({ profiles, records, nextCursor, page }) => (
          <>
            {profiles.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                {profiles.map(profile => (
                  <Pressable
                    key={profile.id}
                    style={[styles.card, { maxWidth: 230 }]}
                    accessibilityRole={profileId ? "text" : "button"}
                    disabled={!!profileId}
                    onPress={() => onProfile?.(profile.id)}
                  >
                    <Text style={styles.title} numberOfLines={1}>{profile.displayName}</Text>
                    <Text style={styles.caption}>
                      평가 {profile.ratedCount}편 · 감상 {profile.reviewCount}개
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {!records.length && <Text style={styles.caption}>표시할 공개 기록이 없어요.</Text>}
            {records.map(record => (
              <Review
                key={record.userId + ":" + record.id}
                record={record}
                onProfile={profileId ? undefined : onProfile}
              />
            ))}
            <Pager
              page={page}
              hasNext={!!nextCursor}
              onPage={target => {
                if (target < page) setCursors(cursors.slice(0, -1));
                else if (nextCursor) setCursors([...cursors, nextCursor]);
              }}
            />
          </>
        )}
      </Resource>
    </>
  );
}

type DirectoryTab = Exclude<SocialTab, "feed">;
const directoryTabs: Record<DirectoryTab, string> = {
  friends: "내 친구", discover: "친구 찾기", incoming: "받은 요청", outgoing: "보낸 요청",
};

export function FriendDirectory({ initialDirectory, news, onProfile, onChange, onFindFriends, revision }: {
  initialDirectory: DirectoryTab;
  news: boolean;
  onProfile: OpenProfile;
  onChange: () => void;
  onFindFriends: () => void;
  revision: number;
}) {
  const [tab, setTab] = useState<DirectoryTab>(initialDirectory);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  function search(text: string) {
    setPage(1);
    setQuery(text);
  }
  return (
    <>
      {!news && (
        <>
          <Choices
            labels={directoryTabs}
            selected={tab}
            onSelect={next => {
              setTab(next);
              search("");
            }}
          />
          <SearchField key={tab} placeholder="닉네임으로 찾기" onSearch={search} />
        </>
      )}
      <Resource<SocialList> key={revision} path={socialQuery(news ? "feed" : tab, query, page)}>
        {({ records, users, hasNext }) => (
          <>
            {records.map(record => (
              <Review key={record.userId + ":" + record.id} record={record} onProfile={onProfile} />
            ))}
            {users.map(user => (
              <FriendCard key={user.id} person={user} onProfile={onProfile} onChange={onChange} />
            ))}
            {!records.length && !users.length && (
              <View style={styles.center}>
                <Text style={styles.caption}>
                  {news ? "친구들이 남긴 별점과 감상을 여기서 볼 수 있어요." : "표시할 회원이 없어요."}
                </Text>
                {news && <Action label="친구 찾기" onPress={onFindFriends} />}
              </View>
            )}
            <Pager page={page} hasNext={hasNext} onPage={setPage} />
          </>
        )}
      </Resource>
    </>
  );
}
