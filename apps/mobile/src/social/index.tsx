import { useI18n } from "@moviemo/i18n/client";
import { useState, type ReactNode } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { View } from "react-native";
import { Text } from "../typography";
import type { OwnProfile, SocialSummary } from "@moviemo/types";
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
  const { userId } = useAccount();
  const { revision } = useSocialRefresh();
  const [tab, setTab] = useState<"profile" | "achievements">(userId && showAchievements ? "achievements" : "profile");
  return (
    <Page>
      <View style={styles.row}>
        <View style={styles.grow}>
          {userId && <SectionTabs
            labels={{ profile: t("내 프로필"), achievements: t("도전과제") }}
            selected={tab}
            onSelect={setTab}
          />}
        </View>
        <IconButton icon="settings-outline" label={t("계정 설정")} onPress={onSettings} />
      </View>
      {userId && <Resource<OwnProfile>
        key={revision}
        path="/api/profile"
        placeholder={tab === "achievements" ? <TitlePlaceholder /> : <ProfilePlaceholder />}
      >
        {profile => <ProfileSummary profile={profile} showAchievements={tab === "achievements"} onCollection={onCollection} />}
      </Resource>}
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
  const { userId } = useAccount();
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
