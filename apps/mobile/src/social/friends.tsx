import { defineMessage, getTranslator } from "@moviemo/i18n";
import { getClientLocale, useI18n } from "@moviemo/i18n/client";
import { useAppearance } from "../appearance";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useArchive } from "../archive";
import { useAuth } from "../auth";
import type { AppRoutes } from "../navigation";
import { useLayoutEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { findAchievement } from "@moviemo/domain";
import { getProfileTasteFacts } from "@moviemo/domain/social-taste";
import type {
  FriendshipAction, OwnProfile, PublicSocial, SocialCollection, SocialList, SocialProfile, SocialSummary, SocialTab,
} from "@moviemo/types";
import { friendshipActions, publicQuery, readSharedCollection, socialQuery } from "./model";
import { RecordPoster, Review, ReviewPlaceholders } from "./review";
import { DirectoryPlaceholder, ProfilePlaceholder } from "./placeholders";
import { VisibilityLine } from "./profile";
import { SafetyActions } from "./safety";
import { Resource, useAccount, useMutation } from "./requests";
import { Action, Avatar, confirmAction, IconButton, Pager, SearchField, useSocialStyles } from "./ui";

type OpenProfile = (id: string) => void;

const actionLabels: Record<FriendshipAction, string> = {
  request: defineMessage("친구 요청"), accept: defineMessage("수락"), decline: defineMessage("거절"), cancel: defineMessage("요청 취소"), remove: defineMessage("친구 삭제"),
};

function describeCollection(person: SocialProfile) {
  const t = getTranslator(getClientLocale());
  if (person.canViewCollection) {
    return t("평가 {rated}편 · 감상 {reviews}개", { rated: person.ratedCount ?? 0, reviews: person.reviewCount ?? 0 });
  }
  return person.collectionVisibility === "friends" ? t("친구에게만 공개된 컬렉션이에요.") : t("비공개 컬렉션이에요.");
}

function FriendCard({ person, onChange, onProfile }: {
  person: SocialProfile;
  onChange: () => void;
  onProfile?: OpenProfile;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { save, saving } = useMutation();
  const { userId } = useAccount();
  const isProfileDetail = !onProfile;
  const navigation = useNavigation<NativeStackNavigationProp<AppRoutes>>();
  useLayoutEffect(() => {
    if (!isProfileDetail) return;
    navigation.setOptions({ title: person.displayName });
    return () => navigation.setOptions({ title: t("회원 프로필") });
  }, [isProfileDetail, navigation, person.displayName, t]);
  const actions = friendshipActions[person.friendship].filter(action => action !== "remove" || isProfileDetail);

  async function modifyFriendship(action: FriendshipAction) {
    if (await save("/api/social", "PUT", { userId: person.id, action })) onChange();
  }
  function handleAction(action: FriendshipAction) {
    if (action === "remove") {
      const notice = [
        t("{name}님을 친구에서 삭제할까요?", { name: person.displayName }),
        t("서로 주고받은 그룹 초대 중 아직 수락하지 않은 초대는 모두 취소돼요."),
      ];
      if (person.commonGroupNames?.length) {
        notice.push(t("이미 함께 가입한 그룹에는 두 사람 모두 남아요."), person.commonGroupNames.join(" · "));
      }
      confirmAction(t("친구 삭제"), notice.join("\n"), () => modifyFriendship(action));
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
          animate={false}
        />
        <View style={isProfileDetail ? { alignItems: "center", gap: 6 } : styles.grow}>
          <Text style={[styles.title, isProfileDetail && { fontSize: 24, textAlign: "center" }]}>{person.displayName}</Text>
          <Text style={styles.caption}>
            {t(findAchievement(person.equippedTitle).title)} · {t("친구 {count}명", { count: person.friendCount })}
          </Text>
        </View>
        {onProfile && <Text style={styles.title}>›</Text>}
      </Pressable>
      {isProfileDetail && person.canViewCollection ? (
        <View style={[styles.card, styles.row]}>
          <View style={[styles.grow, { alignItems: "center" }]}>
            <Text style={styles.caption}>{t("평가한 영화")}</Text>
            <Text style={styles.title}>{t("{count}편", { count: person.ratedCount ?? 0 })}</Text>
          </View>
          <View style={[styles.grow, { alignItems: "center" }]}>
            <Text style={styles.caption}>{t("작성한 리뷰")}</Text>
            <Text style={styles.title}>{t("{count}개", { count: person.reviewCount ?? 0 })}</Text>
          </View>
        </View>
      ) : (
        <Text style={[styles.caption, isProfileDetail && { textAlign: "center" }]}>
          {!person.canViewCollection && <Ionicons name="lock-closed-outline" size={14} />} {describeCollection(person)}
        </Text>
      )}
      {userId !== person.id && (
        <View style={styles.wrap}>
          {person.friendship === "friends" && <Text style={styles.accent}>{t("친구")}</Text>}
          {person.friendship === "outgoing" && <Text style={styles.caption}>{t("요청 보냄")}</Text>}
          {actions.map(action => (
            <Action
              key={action}
              label={t(actionLabels[action])}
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
  const { t } = useI18n();
  const styles = useSocialStyles();
  const facts = getProfileTasteFacts(collection, t);
  if (facts.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{t("이 친구의 취향")}</Text>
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
  const { t } = useI18n();
  const [loadNext, setLoadNext] = useState(false);
  if (!collection.profile.canViewCollection) return null;
  const profile = collection.profile.id;
  const params = new URLSearchParams({ profile, page: String(collection.page + 1) });
  return (
    <>
      {collection.records.map(record => <Review key={record.id} record={record} />)}
      {collection.hasNext && (loadNext ? (
        <Resource<SocialCollection> path={"/api/social?" + params} placeholder={<ReviewPlaceholders />}>
          {next => next.profile.id === profile && <ProfileRecords collection={next} />}
        </Resource>
      ) : (
        <Action label={t("더 보기")} onPress={() => setLoadNext(true)} />
      ))}
    </>
  );
}

export function MemberProfile({ id, onChange }: { id: string; onChange: () => void }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { onMovie } = useAccount();
  const [showAll, setShowAll] = useState(false);
  const params = new URLSearchParams({ profile: id, page: "1" });
  return (
    <Resource<SocialCollection>
      path={"/api/social?" + params}
      refreshWhileVisible
      revalidateAccess
      placeholder={<ProfilePlaceholder friend />}
    >
      {collection => (
        <>
          <FriendCard person={collection.profile} onChange={onChange} />
          {collection.profile.canViewCollection && (
            <>
              <TasteFacts collection={collection} />
              <View style={styles.row}>
                <Text style={[styles.title, styles.grow]}>{showAll ? t("모든 기록") : t("최근 기록")}</Text>
                {(showAll || collection.records.length > 0) && (
                  <Action
                    label={showAll ? t("접기") : t("전체 보기 ›")}
                    quiet
                    onPress={() => setShowAll(!showAll)}
                  />
                )}
              </View>
              {showAll ? (
                <ProfileRecords collection={collection} />
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                  {collection.records.slice(0, 10).map(record => (
                    <Pressable
                      key={record.id}
                      accessibilityRole="button"
                      accessibilityLabel={record.movie.title + " " + (record.rating === null ? t("미평가") : t("{rating}점", { rating: record.rating.toFixed(1) }))}
                      onPress={() => onMovie(record.movie.id)}
                    >
                      <RecordPoster record={record} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {!collection.records.length && <Text style={styles.caption}>{t("아직 기록한 영화가 없어요.")}</Text>}
            </>
          )}
        </>
      )}
    </Resource>
  );
}

function SharedLinkEntry() {
  const { t } = useI18n();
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
      <Text style={styles.label}>{t("리스트 · 티어표 공유 링크")}</Text>
      <TextInput
        style={styles.field}
        accessibilityLabel={t("공유 링크")}
        placeholder={t("받은 주소 붙여넣기")}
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
        <Text style={styles.caption}>{t("현재 연결된 {origin}의 공유 링크를 넣어 주세요.", { origin })}</Text>
      )}
      <Action label={t("열기")} primary disabled={!collection} onPress={openCollection} />
    </View>
  );
}

type CommunityProps =
  | { profileId: string; onProfile?: never }
  | { profileId?: never; onProfile: OpenProfile; revision: number; onSettings?: () => void };

function PublicHeading({ profileName, onSettings }: { profileName?: string; onSettings?: () => void }) {
  const { t } = useI18n();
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
              {profileName ? t("{name}의 장면", { name: profileName }) : t("함께 보는 영화 기록")}
            </Text>
          </View>
          {onSettings && <IconButton icon="settings-outline" label={t("설정")} onPress={onSettings} />}
        </View>
        <Text style={[styles.caption, { fontSize: 15, lineHeight: 24 }]}>{t("공개로 설정된 별점과 감상을 로그인 없이 읽어보세요.")}</Text>
        <View style={styles.row}>
          <Pressable
            style={[styles.grow, { minHeight: 44, justifyContent: "center" }]}
            accessibilityRole="button"
            disabled={!userId && saving}
            onPress={userId ? () => navigation.push("Movies", { query: "", page: 1 }) : openLogin}
          >
            <Text style={[styles.label, { fontSize: 13 }]}>{userId ? t("기록 남기기 ↗") : t("로그인하고 기록 남기기 ↗")}</Text>
          </Pressable>
          {!profileName && (
            <IconButton icon="link-outline" label={t("리스트 · 티어표 공유 링크")} onPress={() => setShowLink(!showLink)} />
          )}
        </View>
      </View>
      {showLink && <SharedLinkEntry />}
    </>
  );
}

export function Community(props: CommunityProps) {
  const { t } = useI18n();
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
      {userId && !profileId && <SearchField placeholder={t("공개 프로필 검색")} onSearch={search} />}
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
                      {t("평가 {rated}편 · 감상 {reviews}개", { rated: profile.ratedCount, reviews: profile.reviewCount })}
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
                {page === 1 ? t("아직 공개된 영화 기록이 없어요.") : t("이 페이지에 남은 공개 기록이 없어요.")}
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
  friends: defineMessage("아직 친구가 없어요. 위에서 닉네임으로 찾아보세요."),
  discover: defineMessage("검색 결과가 없어요."),
  incoming: defineMessage("받은 친구 요청이 없어요."),
  outgoing: defineMessage("보낸 친구 요청이 없어요."),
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
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [page, setPage] = useState(1);
  return (
    <Resource<SocialList>
      key={revision}
      path={socialQuery(tab, query, page)}
      placeholder={<DirectoryPlaceholder friends={tab === "friends"} />}
    >
      {({ users, hasNext }) => (
        <>
          {tab === "friends" && (
            <Text style={styles.title}>{page === 1 && !hasNext ? t("친구 {count}명", { count: users.length }) : t("친구")}</Text>
          )}
          {users.map(person => (
            <FriendCard key={person.id} person={person} onProfile={onProfile} onChange={onChange} />
          ))}
          {!users.length && <Text style={styles.caption}>{t(emptyMessages[tab])}</Text>}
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
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [query, setQuery] = useState("");
  const [showSent, setShowSent] = useState(false);

  return (
    <>
      <VisibilityLine profile={profile} />
      <SearchField key={query} placeholder={t("닉네임으로 친구 찾기")} initialQuery={query} onSearch={setQuery} />
      <Resource<SocialSummary> key={props.revision} path="/api/social?tab=summary" refreshWhileVisible placeholder={false}>
        {summary => (
          <>
            {summary.incomingGroupInvitations > 0 && (
              <Action label={t("받은 그룹 초대 {count}개", { count: summary.incomingGroupInvitations }) + "  ›"} onPress={onOpenGroups} />
            )}
            {!query && summary.incomingRequests > 0 && (
              <>
                <Text style={styles.title}>{t("받은 요청 {count}개", { count: summary.incomingRequests })}</Text>
                <PeopleList {...props} key={summary.incomingRequests} tab="incoming" />
              </>
            )}
          </>
        )}
      </Resource>
      {query ? (
        <>
          <View style={styles.row}>
            <Text style={[styles.title, styles.grow]}>{t("‘{query}’ 검색 결과", { query })}</Text>
            <Action label={t("목록으로")} onPress={() => setQuery("")} />
          </View>
          <PeopleList {...props} key={query} tab="discover" query={query} />
        </>
      ) : (
        <>
          <PeopleList {...props} tab="friends" />
          <Action
            label={showSent ? t("보낸 요청 닫기") : t("보낸 요청 보기")}
            selected={showSent}
            onPress={() => setShowSent(!showSent)}
          />
          {showSent && <PeopleList {...props} tab="outgoing" />}
        </>
      )}
    </>
  );
}
