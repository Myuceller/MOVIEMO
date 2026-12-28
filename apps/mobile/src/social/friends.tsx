import { useAppearance } from "../appearance";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useArchive } from "../archive";
import { useAuth } from "../auth";
import type { AppRoutes } from "../navigation";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { findAchievement } from "@moviemo/domain";
import { getProfileTasteFacts } from "@moviemo/domain/social-taste";
import type {
  FriendshipAction, OwnProfile, PublicSocial, SocialCollection, SocialList, SocialProfile, SocialSummary, SocialTab,
} from "@moviemo/types";
import { friendshipActions, publicQuery, readSharedCollection, socialQuery } from "./model";
import { RecordPoster, Review, ReviewPlaceholders } from "./review";
import { VisibilityLine } from "./profile";
import { SafetyActions } from "./safety";
import { Resource, useAccount, useMutation } from "./requests";
import { Action, Avatar, confirmAction, IconButton, Pager, SearchField, useSocialStyles } from "./ui";

type OpenProfile = (id: string) => void;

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
    <View style={isProfileDetail ? styles.stack : styles.card}>
      <Pressable
        accessibilityRole={onProfile ? "button" : undefined}
        onPress={onProfile && (() => onProfile(person.id))}
        style={isProfileDetail ? styles.center : styles.row}
      >
        <Avatar
          name={person.displayName}
          uri={person.avatarUrl}
          titleId={person.equippedTitle}
          size={isProfileDetail ? 84 : 46}
          animate={isProfileDetail}
        />
        <View style={isProfileDetail ? { alignItems: "center", gap: 6 } : styles.grow}>
          <Text style={[styles.title, isProfileDetail && { fontSize: 24, textAlign: "center" }]}>{person.displayName}</Text>
          <Text style={styles.caption}>
            {findAchievement(person.equippedTitle).title} · 친구 {person.friendCount}명
          </Text>
        </View>
        {onProfile && <Text style={styles.title}>›</Text>}
      </Pressable>
      {isProfileDetail && person.canViewCollection ? (
        <View style={[styles.card, styles.row]}>
          <View style={[styles.grow, { alignItems: "center" }]}>
            <Text style={styles.caption}>평가한 영화</Text>
            <Text style={styles.title}>{person.ratedCount ?? 0}편</Text>
          </View>
          <View style={[styles.grow, { alignItems: "center" }]}>
            <Text style={styles.caption}>작성한 리뷰</Text>
            <Text style={styles.title}>{person.reviewCount ?? 0}개</Text>
          </View>
        </View>
      ) : (
        <Text style={[styles.caption, isProfileDetail && { textAlign: "center" }]}>
          {!person.canViewCollection && <Ionicons name="lock-closed-outline" size={14} />} {describeCollection(person)}
        </Text>
      )}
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

function ProfileRecords({ collection }: { collection: SocialCollection }) {
  const [loadNext, setLoadNext] = useState(false);
  if (!collection.profile.canViewCollection) return null;
  const profile = collection.profile.id;
  const params = new URLSearchParams({ profile, page: String(collection.page + 1) });
  return (
    <>
      {collection.records.map(record => <Review key={record.id} record={record} />)}
      {collection.hasNext && (loadNext ? (
        <Resource<SocialCollection> path={"/api/social?" + params}>
          {next => next.profile.id === profile && <ProfileRecords collection={next} />}
        </Resource>
      ) : (
        <Action label="더 보기" onPress={() => setLoadNext(true)} />
      ))}
    </>
  );
}

export function MemberProfile({ id, onChange }: { id: string; onChange: () => void }) {
  const styles = useSocialStyles();
  const { onMovie } = useAccount();
  const [showAll, setShowAll] = useState(false);
  const params = new URLSearchParams({ profile: id, page: "1" });
  return (
    <Resource<SocialCollection> path={"/api/social?" + params} refreshWhileVisible>
      {collection => (
        <>
          <FriendCard person={collection.profile} onChange={onChange} />
          {collection.profile.canViewCollection && (
            <>
              <TasteFacts collection={collection} />
              <View style={styles.row}>
                <Text style={[styles.title, styles.grow]}>{showAll ? "모든 기록" : "최근 기록"}</Text>
                {(showAll || collection.records.length > 0) && (
                  <Action
                    label={showAll ? "접기" : "전체 보기 ›"}
                    quiet
                    onPress={() => setShowAll(!showAll)}
                  />
                )}
              </View>
              {showAll ? (
                <ProfileRecords collection={collection} />
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                  {collection.records.slice(0, 5).map(record => (
                    <Pressable
                      key={record.id}
                      accessibilityRole="button"
                      accessibilityLabel={record.movie.title + (record.rating === null ? " 미평가" : " " + record.rating.toFixed(1) + "점")}
                      onPress={() => onMovie(record.movie.id)}
                    >
                      <RecordPoster record={record} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {!collection.records.length && <Text style={styles.caption}>아직 기록한 영화가 없어요.</Text>}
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

  const collection = readSharedCollection(value, origin);
  function openCollection() {
    if (!collection) return;
    if (collection.kind === "lists") onOpenList(collection.id);
    else onOpenTier(collection.id);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.label}>리스트 · 티어표 공유 링크</Text>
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
  );
}

type CommunityProps =
  | { profileId: string; onProfile?: never }
  | { profileId?: never; onProfile: OpenProfile; revision: number; onSettings?: () => void };

function PublicHeading({ profileName, onSettings }: { profileName?: string; onSettings?: () => void }) {
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const { saving } = useArchive();
  const { openLogin } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<AppRoutes>>();
  const [showLink, setShowLink] = useState(false);
  return (
    <>
      <View style={{ gap: 14 }}>
        <View style={styles.row}>
          <View style={[styles.grow, { gap: 12 }]}>
            <Text style={[styles.caption, { fontSize: 9, letterSpacing: 1.5, lineHeight: 12 }]}>SCENES WE SHARE</Text>
            <Text accessibilityRole="header" style={[styles.heading, { fontSize: 28, letterSpacing: -1.6 }]}>
              {profileName ? profileName + "의 장면" : "함께 보는 영화 기록"}
            </Text>
          </View>
          {onSettings && <IconButton icon="settings-outline" label="설정" onPress={onSettings} />}
        </View>
        <Text style={[styles.caption, { fontSize: 15, lineHeight: 24 }]}>공개로 설정된 별점과 감상을 로그인 없이 읽어보세요.</Text>
        <View style={styles.row}>
          <Pressable
            style={[styles.grow, { minHeight: 44, justifyContent: "center" }]}
            accessibilityRole="button"
            disabled={!userId && saving}
            onPress={userId ? () => navigation.push("Movies", { query: "", page: 1 }) : openLogin}
          >
            <Text style={[styles.label, { fontSize: 13 }]}>{userId ? "기록 남기기 ↗" : "로그인하고 기록 남기기 ↗"}</Text>
          </Pressable>
          {!profileName && (
            <IconButton icon="link-outline" label="리스트 · 티어표 공유 링크" onPress={() => setShowLink(!showLink)} />
          )}
        </View>
      </View>
      {showLink && <SharedLinkEntry />}
    </>
  );
}

export function Community(props: CommunityProps) {
  const { onProfile, profileId } = props;
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const [query, setQuery] = useState("");
  const [cursors, setCursors] = useState<string[]>([]);
  const showProfiles = Boolean(userId && query);

  function search(text: string) {
    setCursors([]);
    setQuery(text);
  }
  return (
    <>
      {profileId === undefined && <PublicHeading onSettings={props.onSettings} />}
      {userId && !profileId && <SearchField placeholder="공개 프로필 검색" onSearch={search} />}
      <Resource<PublicSocial>
        key={profileId === undefined ? props.revision : profileId}
        path={publicQuery(query, profileId, cursors.at(-1))}
        placeholder={<ReviewPlaceholders />}
        refreshWhileVisible
      >
        {({ profiles, records, nextCursor, page }) => (
          <>
            {profileId && <PublicHeading profileName={profiles[0]?.displayName} />}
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
            {!records.length && (
              <Text style={[styles.caption, { textAlign: "center", paddingVertical: 108 }]}>
                {page === 1 ? "아직 공개된 영화 기록이 없어요." : "이 페이지에 남은 공개 기록이 없어요."}
              </Text>
            )}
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
          {tab === "friends" && (
            <Text style={styles.title}>{page === 1 && !hasNext ? "친구 " + users.length + "명" : "친구"}</Text>
          )}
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

export function FriendDirectory({ onOpenGroups, profile, ...props }: DirectoryProps & {
  onOpenGroups: () => void;
  profile?: OwnProfile;
}) {
  const styles = useSocialStyles();
  const [query, setQuery] = useState("");
  const [showSent, setShowSent] = useState(false);

  return (
    <>
      <VisibilityLine profile={profile} />
      <SearchField key={query} placeholder="닉네임으로 친구 찾기" initialQuery={query} onSearch={setQuery} />
      <Resource<SocialSummary> key={props.revision} path="/api/social?tab=summary" refreshWhileVisible placeholder={false}>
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
