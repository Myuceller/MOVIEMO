import { useAppearance } from "../appearance";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { findAchievement, formatWatchedDate } from "@moviemo/domain";
import { getProfileTasteFacts } from "@moviemo/domain/social-taste";
import type {
  FriendshipAction, PublicSocial, SocialCollection, SocialList, SocialProfile, SocialRecord, SocialSummary, SocialTab,
} from "@moviemo/types";
import { friendshipActions, publicQuery, readSharedCollection, socialQuery } from "./model";
import { SafetyActions } from "./safety";
import { Resource, useAccount, useMutation } from "./requests";
import { Action, Avatar, confirmAction, MovieRow, Pager, SearchField, useSocialStyles } from "./ui";

type OpenProfile = (id: string) => void;

function Review({ record, onProfile }: { record: SocialRecord; onProfile?: OpenProfile }) {
  const styles = useSocialStyles();
  const { onMovie } = useAccount();
  const [revealed, setRevealed] = useState(false);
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
        !record.spoiler || revealed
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
  request: "친구 요청", accept: "수락", decline: "거절", cancel: "요청 취소", remove: "친구 삭제",
};

function describeCollection(person: SocialProfile) {
  if (person.canViewCollection) {
    return "평가 " + (person.ratedCount ?? 0) + "편 · 감상 " + (person.reviewCount ?? 0) + "개";
  }
  return person.collectionVisibility === "friends" ? "친구에게만 공개된 컬렉션이에요." : "비공개 컬렉션이에요.";
}

function FriendCard({ person, onChange, onProfile }: {
  person: SocialProfile;
  onChange: () => void;
  onProfile?: OpenProfile;
}) {
  const styles = useSocialStyles();
  const { save, saving } = useMutation();
  const { userId } = useAccount();
  const isProfileDetail = !onProfile;
  const actions = friendshipActions[person.friendship].filter(action => action !== "remove" || isProfileDetail);

  async function modifyFriendship(action: FriendshipAction) {
    if (await save("/api/social", "PUT", { userId: person.id, action })) onChange();
  }
  function handleAction(action: FriendshipAction) {
    if (action === "remove") {
      const notice = [
        person.displayName + "님을 친구에서 삭제할까요?",
        "서로 주고받은 그룹 초대 중 아직 수락하지 않은 초대는 모두 취소돼요.",
      ];
      if (person.commonGroupNames?.length) {
        notice.push("이미 함께 가입한 그룹에는 두 사람 모두 남아요.", person.commonGroupNames.join(" · "));
      }
      confirmAction("친구 삭제", notice.join("\n"), () => modifyFriendship(action));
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
      <Text style={styles.caption}>{describeCollection(person)}</Text>
      {userId !== person.id && (
        <View style={styles.wrap}>
          {person.friendship === "friends" && <Text style={styles.accent}>친구</Text>}
          {person.friendship === "outgoing" && <Text style={styles.caption}>요청 보냄</Text>}
          {actions.map(action => (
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

function TasteFacts({ collection }: { collection: SocialCollection }) {
  const styles = useSocialStyles();
  const facts = getProfileTasteFacts(collection);
  if (facts.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>이 친구의 취향</Text>
      {facts.map(({ label, value }) => (
        <View key={label} style={styles.row} accessible>
          <Text style={[styles.caption, styles.grow]}>{label}</Text>
          <Text style={[styles.label, styles.grow]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

export function MemberProfile({ id, onChange }: { id: string; onChange: () => void }) {
  const styles = useSocialStyles();
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ profile: id, page: String(page) });
  return (
    <Resource<SocialCollection> path={"/api/social?" + params} refreshWhileVisible>
      {collection => (
        <>
          <FriendCard person={collection.profile} onChange={onChange} />
          {collection.profile.canViewCollection && (
            <>
              <TasteFacts collection={collection} />
              {collection.records.map(record => <Review key={record.id} record={record} />)}
              {!collection.records.length && <Text style={styles.caption}>아직 기록한 영화가 없어요.</Text>}
              <Pager page={page} hasNext={collection.hasNext} onPage={setPage} />
            </>
          )}
        </>
      )}
    </Resource>
  );
}

function SharedLinkEntry() {
  const styles = useSocialStyles();
  const { colors } = useAppearance();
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
            placeholderTextColor={colors.muted}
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
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const [query, setQuery] = useState("");
  const [cursors, setCursors] = useState<string[]>([]);
  const showProfiles = Boolean(profileId || (userId && query));

  function search(text: string) {
    setCursors([]);
    setQuery(text);
  }
  return (
    <>
      {!profileId && <SharedLinkEntry />}
      {userId && !profileId && <SearchField placeholder="공개 프로필 검색" onSearch={search} />}
      {!userId && !profileId && <Text style={styles.caption}>계정을 연결하면 닉네임으로 검색할 수 있어요.</Text>}
      <Resource<PublicSocial> path={publicQuery(query, profileId, cursors.at(-1))} refreshWhileVisible>
        {({ profiles, records, nextCursor, page }) => (
          <>
            {showProfiles && profiles.length > 0 && (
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
            {profileId && profiles.length > 0 && (
              <SafetyActions
                name={profiles[0].displayName}
                target={{ targetType: "profile", targetUserId: profileId }}
              />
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
const emptyMessages: Record<DirectoryTab, string> = {
  friends: "아직 친구가 없어요. 위에서 닉네임으로 찾아보세요.",
  discover: "검색 결과가 없어요.",
  incoming: "받은 친구 요청이 없어요.",
  outgoing: "보낸 친구 요청이 없어요.",
};

interface DirectoryProps {
  onProfile: OpenProfile;
  onChange: () => void;
  revision: number;
}

function PeopleList({ tab, query = "", onProfile, onChange, revision }: DirectoryProps & {
  tab: DirectoryTab;
  query?: string;
}) {
  const styles = useSocialStyles();
  const [page, setPage] = useState(1);
  return (
    <Resource<SocialList> key={revision} path={socialQuery(tab, query, page)}>
      {({ users, hasNext }) => (
        <>
          {users.map(person => (
            <FriendCard key={person.id} person={person} onProfile={onProfile} onChange={onChange} />
          ))}
          {!users.length && <Text style={styles.caption}>{emptyMessages[tab]}</Text>}
          <Pager page={page} hasNext={hasNext} onPage={setPage} />
        </>
      )}
    </Resource>
  );
}

export function FriendDirectory({ onOpenGroups, ...props }: DirectoryProps & { onOpenGroups: () => void }) {
  const styles = useSocialStyles();
  const [query, setQuery] = useState("");
  const [showSent, setShowSent] = useState(false);

  return (
    <>
      <SearchField key={query} placeholder="닉네임으로 친구 찾기" initialQuery={query} onSearch={setQuery} />
      <Resource<SocialSummary> key={props.revision} path="/api/social?tab=summary" refreshWhileVisible>
        {summary => (
          <>
            {summary.incomingGroupInvitations > 0 && (
              <Action label={"받은 그룹 초대 " + summary.incomingGroupInvitations + "개  ›"} onPress={onOpenGroups} />
            )}
            {!query && summary.incomingRequests > 0 && (
              <>
                <Text style={styles.title}>받은 요청 {summary.incomingRequests}개</Text>
                <PeopleList {...props} key={summary.incomingRequests} tab="incoming" />
              </>
            )}
          </>
        )}
      </Resource>
      {query ? (
        <>
          <View style={styles.row}>
            <Text style={[styles.title, styles.grow]}>‘{query}’ 검색 결과</Text>
            <Action label="목록으로" onPress={() => setQuery("")} />
          </View>
          <PeopleList {...props} key={query} tab="discover" query={query} />
        </>
      ) : (
        <>
          <Text style={styles.title}>내 친구</Text>
          <PeopleList {...props} tab="friends" />
          <Action
            label={showSent ? "보낸 요청 닫기" : "보낸 요청 보기"}
            selected={showSent}
            onPress={() => setShowSent(!showSent)}
          />
          {showSent && <PeopleList {...props} tab="outgoing" />}
        </>
      )}
    </>
  );
}
