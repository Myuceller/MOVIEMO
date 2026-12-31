import { useI18n } from "@moviemo/i18n/client";
import { useState, type ReactNode } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { View } from "react-native";
import { Text } from "../typography";
import type { OwnProfile, SocialSummary } from "@moviemo/types";
import { GuestNotice } from "../workspace-header";
import { useArchive } from "../archive";
import { useAuth } from "../auth";
import type { AppRoutes } from "../navigation";
import { Community, FriendDirectory, MemberProfile } from "./friends";
import { GroupDirectory, GroupPage } from "./groups";
import { socialViewer, type SocialScreenProps } from "./model";
import { ProfilePlaceholder, TitlePlaceholder } from "./placeholders";
import { SharedListDetail } from "./shares";
import { ProfileEditor, ProfileSummary } from "./profile";
import { Resource, SocialContext, useAccount, useSocialRefresh } from "./requests";
import { Action, IconButton, Loading, Page, SectionTabs, useSocialStyles } from "./ui";
import { GuideTarget } from "../onboarding";

export { SafetySettings as SettingsSafety } from "./safety";

export function AccountBoundary({
  origin, onMovie, onOpenList, onOpenTier, children,
}: SocialScreenProps & { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  const viewer = socialViewer(session);
  return (
    <SocialContext.Provider
      key={origin + "/" + (viewer.userId ?? "visitor")}
      value={{ origin, onMovie, onOpenList, onOpenTier, ...viewer }}
    >
      {children}
    </SocialContext.Provider>
  );
}

function ConnectAccount() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { openLogin } = useAuth();
  const { userId } = useAccount();
  const { saving } = useArchive();
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{userId ? t("게스트 계정") : t("기기에 저장한 기록")}</Text>
      <Text style={styles.note}>
        {userId
          ? t("새로 가입하면 지금 쓰는 프로필을 유지해요. 기존 계정으로 로그인하면 기록과 친구, 그룹을 그 계정에 합칠 수 있어요.")
          : t("계정을 연결하면 기기 기록을 백업하고 친구와 그룹 투표를 할 수 있어요.")}
      </Text>
      <Action label={t("계정 연결")} primary disabled={saving} onPress={openLogin} />
    </View>
  );
}

interface ProfileActions {
  showAchievements?: boolean;
  onSettings: () => void;
  onCollection: (filter?: "all" | "reviews") => void;
}

type ProfileProps = SocialScreenProps & ProfileActions;

export function ProfileScreen(props: ProfileProps) {
  return (
    <AccountBoundary {...props}>
      <MyProfile {...props} />
    </AccountBoundary>
  );
}

function MyProfile({ showAchievements, onSettings, onCollection }: ProfileActions) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { userId, isMember } = useAccount();
  const { revision } = useSocialRefresh();
  const [tab, setTab] = useState<"profile" | "achievements">(isMember && showAchievements ? "achievements" : "profile");
  const shortcuts = (
    <View style={styles.wrap}>
      <Action label={t("내 컬렉션")} onPress={() => onCollection()} />
      <Action label={userId ? t("프로필 · 계정 설정") : t("설정")} onPress={onSettings} />
    </View>
  );
  if (!userId) {
    return (
      <Page>
        {shortcuts}
        <ConnectAccount />
      </Page>
    );
  }
  return (
    <Page>
      {isMember && (
        <SectionTabs
          labels={{ profile: t("내 프로필"), achievements: t("도전과제") }}
          selected={tab}
          onSelect={setTab}
        />
      )}
      {tab === "profile" && shortcuts}
      {!isMember && <ConnectAccount />}
      <Resource<OwnProfile>
        key={revision}
        path="/api/profile"
        placeholder={tab === "achievements" ? <TitlePlaceholder /> : <ProfilePlaceholder />}
      >
        {profile => <ProfileSummary profile={profile} showAchievements={tab === "achievements"} onCollection={onCollection} />}
      </Resource>
    </Page>
  );
}

export function SettingsProfile() {
  return (
    <Resource<OwnProfile> path="/api/profile" placeholder={<ProfilePlaceholder editing />}>
      {profile => <ProfileEditor profile={profile} />}
    </Resource>
  );
}

export function MemberProfileScreen(props: SocialScreenProps & { profileId: string }) {
  return (
    <AccountBoundary {...props}>
      <Page backToTop>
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

export function GroupScreen(props: SocialScreenProps & { groupId: string; sharedListId?: string; onLeave: () => void }) {
  return (
    <AccountBoundary {...props}>
      {props.sharedListId
        ? <SharedListDetail groupId={props.groupId} listId={props.sharedListId} />
        : <GroupPage groupId={props.groupId} onLeave={props.onLeave} />}
    </AccountBoundary>
  );
}

type Tab = "friends" | "groups" | "public";
interface InitialSelection {
  profile?: OwnProfile;
  initialTab?: Tab;
  onSettings?: () => void;
}

export function FriendsScreen(props: SocialScreenProps & InitialSelection) {
  return (
    <AccountBoundary {...props}>
      <FriendsHome profile={props.profile} initialTab={props.initialTab} onSettings={props.onSettings} />
    </AccountBoundary>
  );
}

function FriendsHome({ initialTab, onSettings, profile }: InitialSelection) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const navigation = useNavigation<NativeStackNavigationProp<AppRoutes>>();
  const { userId, isMember } = useAccount();
  const [tab, setTab] = useState<Tab>(initialTab ?? "friends");
  const { revision, refresh } = useSocialRefresh();
  const community = !userId || tab === "public";

  // 목록을 교체하지 않고 상세 화면을 쌓아 검색어, 페이지, 스크롤 위치를 유지한다.
  function openProfile(id: string) {
    navigation.push("MemberProfile", { id });
  }

  if (community) {
    return (
      <Page floatingMenu={initialTab !== "public"} onRefresh={refresh}>
        {!userId && initialTab !== "public" && (
          <View style={{ marginHorizontal: -18, marginTop: -18, marginBottom: 14 }}>
            <GuestNotice />
          </View>
        )}
        <Community revision={revision} onProfile={openProfile} onSettings={onSettings} />
      </Page>
    );
  }

  return (
    <Page key={tab} floatingMenu onRefresh={refresh}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.heading, styles.grow]}>{t("친구들의 장면")}</Text>
        <IconButton icon="globe-outline" label={t("공개 기록")} onPress={() => navigation.push("Community")} />
        {onSettings && <IconButton icon="settings-outline" label={t("프로필 설정")} onPress={onSettings} />}
      </View>
      <GuideTarget step="friends">
        <SectionTabs<"groups" | "friends">
          labels={{ groups: t("그룹"), friends: t("친구") }}
          selected={tab}
          onSelect={setTab}
        />
      </GuideTarget>
      {tab === "friends" && !isMember && profile?.id === userId && (
        <View style={styles.row}>
          <Text style={[styles.label, styles.grow]}>{t("내 닉네임 · {name}", { name: profile.displayName })}</Text>
          <Action label={t("닉네임 변경")} onPress={onSettings ?? (() => navigation.push("Settings"))} />
        </View>
      )}
      {tab === "groups" && (
        <Resource<SocialSummary> key={revision} path="/api/social?tab=summary" refreshWhileVisible placeholder={false}>
          {summary => summary.incomingRequests > 0 && (
            <Action label={t("받은 친구 요청 {count}", { count: summary.incomingRequests })} onPress={() => setTab("friends")} />
          )}
        </Resource>
      )}
      {tab === "groups" && (
        <GroupDirectory
          revision={revision}
          onChange={refresh}
          onOpen={id => navigation.push("Group", { id })}
        />
      )}
      {tab === "friends" && (
        <FriendDirectory
          profile={profile}
          onProfile={openProfile}
          onChange={refresh}
          onOpenGroups={() => setTab("groups")}
          revision={revision}
        />
      )}
    </Page>
  );
}
