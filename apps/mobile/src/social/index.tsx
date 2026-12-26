import { useState, type ReactNode } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Text, View } from "react-native";
import type { OwnProfile, SocialSummary } from "@moviemo/types";
import { useArchive } from "../archive";
import { useAuth } from "../auth";
import { ServiceInfo, Withdrawal } from "../auth/account-settings";
import type { AppRoutes } from "../navigation";
import { Community, FriendDirectory, MemberProfile } from "./friends";
import { GroupDirectory, GroupPage } from "./groups";
import type { SocialScreenProps } from "./model";
import { SafetySettings } from "./safety";
import { ProfileEditor } from "./profile";
import { Resource, SocialContext, useAccount, useSocialRefresh } from "./requests";
import { Action, Choices, confirmAction, Loading, Page, styles } from "./ui";

function AccountBoundary({ origin, onMovie, onOpenList, onOpenTier, children }: SocialScreenProps & { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  const member = session && !session.user.is_anonymous ? session : null;
  const userId = member?.user.id ?? null;
  return (
    <SocialContext.Provider
      key={origin + "/" + (userId ?? "visitor")}
      value={{ origin, onMovie, onOpenList, onOpenTier, userId, token: member?.access_token }}
    >
      {children}
    </SocialContext.Provider>
  );
}

function ConnectForFriends() {
  const { openLogin } = useAuth();
  const { saving } = useArchive();
  return (
    <View style={styles.card}>
      <Text style={styles.title}>친구와 함께 보는 영화</Text>
      <Text style={styles.note}>계정을 연결하면 친구를 찾고 그룹에서 다음에 볼 영화를 투표로 정할 수 있어요.</Text>
      <Action label="계정 연결하기" primary disabled={saving} onPress={openLogin} />
    </View>
  );
}

type ProfileProps = SocialScreenProps & { showAchievements?: boolean };

export function ProfileScreen(props: ProfileProps) {
  return (
    <AccountBoundary {...props}>
      <MyProfile showAchievements={props.showAchievements} />
    </AccountBoundary>
  );
}

function MyProfile({ showAchievements }: { showAchievements?: boolean }) {
  const { userId, origin } = useAccount();
  const { session, signOut } = useAuth();
  if (!userId || !session) return <Page><ConnectForFriends /><ServiceInfo origin={origin} /></Page>;
  const providers = session?.user.identities?.map(identity => identity.provider) ?? [];
  const methods = [];
  if (providers.includes("apple")) methods.push("Apple");
  if (providers.includes("google")) methods.push("Google");
  if (providers.includes("kakao")) methods.push("카카오");
  if (providers.includes("email")) methods.push("이메일");
  return (
    <Page>
      <Resource<OwnProfile> path="/api/profile">
        {profile => <ProfileEditor profile={profile} showAchievements={showAchievements} />}
      </Resource>
      <View style={styles.card}>
        <Text style={styles.label}>연결된 계정과 기록 백업</Text>
        <Text style={styles.note}>{session?.user.email || "연결된 이메일 없음"}</Text>
        {methods.length > 0 && <Text style={styles.caption}>{methods.join(" · ")}</Text>}
        <Text style={styles.note}>
          관람 기록과 찜은 이 계정에 자동으로 저장돼요. 다른 기기에서도 같은 계정을 연결하면 이어서 볼 수 있어요.
        </Text>
      </View>
      <SafetySettings />
      <ServiceInfo origin={origin} />
      <Withdrawal origin={origin} member={session} onExit={signOut} />
      <Action
        label="이 기기에서 로그아웃"
        onPress={() => confirmAction("로그아웃", "이 기기에서 로그아웃해도 계정에 저장한 기록은 남아요.", signOut)}
      />
    </Page>
  );
}

export function MemberProfileScreen(props: SocialScreenProps & { profileId: string }) {
  return (
    <AccountBoundary {...props}>
      <Page>
        <ViewedProfile profileId={props.profileId} />
      </Page>
    </AccountBoundary>
  );
}

function ViewedProfile({ profileId }: { profileId: string }) {
  const { userId } = useAccount();
  const { refresh } = useSocialRefresh();
  if (!userId) {
    return <Community profileId={profileId} />;
  }
  return <MemberProfile id={profileId} onChange={refresh} />;
}

export function GroupScreen(props: SocialScreenProps & { groupId: string; onLeave: () => void }) {
  return (
    <AccountBoundary {...props}>
      <GroupPage groupId={props.groupId} onLeave={props.onLeave} />
    </AccountBoundary>
  );
}

type Tab = "news" | "friends" | "groups" | "public";
type InitialSelection = { initialTab?: Tab };

export function FriendsScreen(props: SocialScreenProps & InitialSelection) {
  return (
    <AccountBoundary {...props}>
      <FriendsHome initialTab={props.initialTab} />
    </AccountBoundary>
  );
}

function FriendsHome({ initialTab }: InitialSelection) {
  const navigation = useNavigation<NativeStackNavigationProp<AppRoutes>>();
  const { userId } = useAccount();
  const [tab, setTab] = useState<Tab>(initialTab ?? "news");
  const [directory, setDirectory] = useState<"friends" | "discover" | "incoming">("friends");
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(count => count + 1);
  const community = !userId || tab === "public";

  function openDirectory(section: typeof directory) {
    setTab("friends");
    setDirectory(section);
  }

  // 목록을 교체하지 않고 상세 화면을 쌓아 검색어, 페이지, 스크롤 위치를 유지한다.
  function openProfile(id: string) {
    navigation.push("MemberProfile", { id });
  }

  const hasPublicHeader = initialTab === "public" && community;
  return (
    <Page key={tab}>
      <View style={styles.row}>
        <View style={styles.grow}>
          {!hasPublicHeader && (
            <Text style={styles.heading}>{community ? "공개 기록" : "친구들의 장면"}</Text>
          )}
        </View>
        <Action label="새로고침" onPress={refresh} />
      </View>
      {userId && (
        <>
          <Choices
            labels={{ news: "소식", groups: "그룹", friends: "친구", public: "공개" }}
            selected={tab}
            onSelect={item => {
              if (item === "friends") openDirectory("friends");
              else setTab(item);
            }}
          />
          <Resource<SocialSummary> key={revision} path="/api/social?tab=summary" refreshWhileVisible>
            {summary => (
              <>
                {summary.incomingRequests > 0 && tab !== "friends" && (
                  <Action label={"받은 요청 " + summary.incomingRequests} onPress={() => openDirectory("incoming")} />
                )}
                {summary.incomingGroupInvitations > 0 && tab !== "groups" && (
                  <Action label={"그룹 초대 " + summary.incomingGroupInvitations} onPress={() => setTab("groups")} />
                )}
              </>
            )}
          </Resource>
        </>
      )}
      {!userId && tab !== "public" && <ConnectForFriends />}
      {community && <Community key={revision} onProfile={openProfile} />}
      {userId && tab === "groups" && (
        <GroupDirectory
          revision={revision}
          onChange={refresh}
          onOpen={id => navigation.push("Group", { id })}
        />
      )}
      {userId && (tab === "news" || tab === "friends") && (
        <FriendDirectory
          key={directory}
          initialDirectory={directory}
          news={tab === "news"}
          onProfile={openProfile}
          onChange={refresh}
          onFindFriends={() => openDirectory("discover")}
          revision={revision}
        />
      )}
    </Page>
  );
}
