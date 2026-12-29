import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useMemo, useState } from "react";
import { File } from "expo-file-system";
import { Alert, Pressable, Share, Text, TextInput, View } from "react-native";
import { findAchievement } from "@moviemo/domain";
import type { CollectionVisibility, FilmListSummary, OwnProfile, TierListSummary } from "@moviemo/types";
import { useArchive } from "../archive";
import { TitleGallery } from "./achievements";
import { profileRecords } from "./profile-model";
import { getProfileChanges } from "./model";
import { pickPhoto } from "./photo";
import { Resource, useAccount, useMutation, useSocialRefresh } from "./requests";
import { Action, Avatar, Choices, confirmAction, useSocialStyles } from "./ui";

function useVisibilityLabels(): Record<CollectionVisibility, string> {
  const { t } = useI18n();
  return { private: t("나만 보기"), friends: t("친구에게만"), public: t("전체 공개") };
}

const visibilityDescriptions: Record<CollectionVisibility, string> = {
  private: defineMessage("내 별점과 리뷰를 나만 볼 수 있어요."),
  friends: defineMessage("수락한 친구가 내 별점과 리뷰를 볼 수 있어요."),
  public: defineMessage("로그인하지 않은 사람도 지금까지 남긴 별점과 리뷰, 앞으로 남길 기록을 볼 수 있어요."),
};

export function VisibilityLine({ profile }: { profile?: OwnProfile }) {
  const { userId } = useAccount();
  const { refresh, revision } = useSocialRefresh();
  if (profile && userId === profile.id) return <VisibilityEditor profile={profile} onChange={refresh} />;
  return (
    <Resource<OwnProfile> key={revision} path="/api/profile" placeholder={<View style={{ height: 44 }} />}>
      {current => <VisibilityEditor profile={current} onChange={refresh} />}
    </Resource>
  );
}

function VisibilityEditor({ profile, onChange }: { profile: OwnProfile; onChange: () => void }) {
  const visibilityLabels = useVisibilityLabels();
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { isMember } = useAccount();
  const [expanded, setExpanded] = useState(false);
  const { save, saving } = useMutation();

  async function changeVisibility(collectionVisibility: CollectionVisibility) {
    const updated = await save<OwnProfile>("/api/social", "PATCH", { collectionVisibility });
    if (updated) {
      setExpanded(false);
      onChange();
    }
  }

  function confirmVisibility(visibility: CollectionVisibility) {
    if (visibility === "private") {
      void changeVisibility(visibility);
      return;
    }
    confirmAction(t("기록 공개 범위 변경"), t(visibilityDescriptions[visibility]) + " " + t("이전 기록에도 적용돼요."),
      () => changeVisibility(visibility), "default");
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={[styles.row, { minHeight: 44 }]}
      >
        <Text style={styles.caption}>{t("내 기록 공개")}</Text>
        <Text style={[styles.label, styles.grow]}>{visibilityLabels[profile.collectionVisibility]}</Text>
        <Text style={styles.title}>{expanded ? "⌄" : "›"}</Text>
      </Pressable>
      {expanded && (
        <View style={styles.card}>
          <Text style={styles.label}>{t("내 기록 공개 범위")}</Text>
          <Text style={styles.note}>{t(visibilityDescriptions[profile.collectionVisibility])}</Text>
          <Choices
            labels={visibilityLabels}
            selected={profile.collectionVisibility}
            disabled={saving}
            onSelect={visibility => {
              if (visibility !== profile.collectionVisibility) confirmVisibility(visibility);
            }}
          />
          {isMember && <Text style={styles.caption}>{t("영화 리스트와 티어표의 공개 범위는 각각 설정할 수 있어요.")}</Text>}
        </View>
      )}
    </>
  );
}

interface ProfileSummaryProps {
  profile: OwnProfile;
  showAchievements?: boolean;
  onCollection: (filter: "all" | "reviews") => void;
}

export function ProfileSummary({ profile, showAchievements, onCollection }: ProfileSummaryProps) {
  const { t } = useI18n();
  const visibilityLabels = useVisibilityLabels();
  const styles = useSocialStyles();
  const { origin, isMember } = useAccount();
  const [equippedTitle, setEquippedTitle] = useState(profile.equippedTitle);

  async function shareProfile() {
    try {
      await Share.share({ message: origin + "/people/" + encodeURIComponent(profile.id) });
    } catch {
      Alert.alert(t("프로필 링크를 공유하지 못했어요."));
    }
  }

  if (showAchievements && isMember) {
    return (
      <TitleGallery
        userId={profile.id}
        onEquipped={setEquippedTitle}
        avatarUrl={profile.avatarUrl}
        name={profile.displayName}
      />
    );
  }

  return (
    <>
      <View style={styles.card}>
        <View style={styles.row}>
          <Avatar name={profile.displayName} uri={profile.avatarUrl} titleId={equippedTitle} size={72} />
          <View style={styles.grow}>
            <Text style={styles.accent}>{t(findAchievement(equippedTitle).title)}</Text>
            <Text style={styles.title}>{profile.displayName}</Text>
            <Text style={styles.caption}>{visibilityLabels[profile.collectionVisibility]}</Text>
          </View>
        </View>
        <RecordStatistics onCollection={onCollection} />
        {profile.collectionVisibility === "public" && (
          <Action label={t("공개 프로필 링크 공유")} onPress={shareProfile} />
        )}
      </View>
      {isMember && <ProfileLists />}
    </>
  );
}

export function ProfileEditor({ profile }: { profile: OwnProfile }) {
  const { t } = useI18n();
  const visibilityLabels = useVisibilityLabels();
  const { isMember } = useAccount();
  const styles = useSocialStyles();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [visibility, setVisibility] = useState(profile.collectionVisibility);
  const [savedProfile, setSavedProfile] = useState(profile);
  const { refresh } = useSocialRefresh();
  const { save, saving } = useMutation();
  const changes = getProfileChanges(savedProfile, { displayName, collectionVisibility: visibility });

  async function saveProfile() {
    if (!changes) return;
    const updated = await save<OwnProfile>("/api/social", "PATCH", changes);
    if (!updated) return;
    setSavedProfile(updated);
    setDisplayName(updated.displayName);
    setVisibility(selected => selected === visibility ? updated.collectionVisibility : selected);
    refresh();
    Alert.alert(t("프로필을 저장했어요."));
  }

  function confirmSave() {
    if (!changes?.collectionVisibility || changes.collectionVisibility === "private") {
      void saveProfile();
      return;
    }
    Alert.alert(t("기록 공개 범위 변경"), t(visibilityDescriptions[visibility]) + " " + t("이전 기록에도 적용돼요."), [
      { text: t("취소"), style: "cancel" },
      { text: t("저장"), onPress: saveProfile },
    ]);
  }

  async function changeAvatar() {
    const photo = await pickPhoto(false);
    if (!photo) return;
    const body = new FormData();
    // Expo fetch는 multipart 본문을 만들 때 파일의 bytes()를 읽는다.
    body.append("file", new File(photo.uri));
    const updated = await save<OwnProfile>("/api/profile/avatar", "POST", body);
    if (updated) {
      setAvatarUrl(updated.avatarUrl);
      refresh();
    }
  }

  async function removeAvatar() {
    const updated = await save<OwnProfile>("/api/profile/avatar", "DELETE");
    if (updated) {
      setAvatarUrl(updated.avatarUrl);
      refresh();
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Avatar
          name={displayName || savedProfile.displayName}
          uri={avatarUrl}
          titleId={savedProfile.equippedTitle}
          size={72}
          animate={false}
          showGlow={false}
        />
        <View style={styles.grow}>
          <Text style={styles.accent}>{t(findAchievement(savedProfile.equippedTitle).title)}</Text>
          <Text style={styles.title}>{displayName || savedProfile.displayName}</Text>
        </View>
      </View>
      {isMember && (
        <View style={styles.wrap}>
          <Action label={t("사진 변경")} disabled={saving} onPress={changeAvatar} />
          {!!avatarUrl && (
            <Action
              label={t("사진 삭제")}
              disabled={saving}
              onPress={() => confirmAction(t("사진 삭제"), t("기본 프로필로 돌아갈까요?"), removeAvatar)}
            />
          )}
        </View>
      )}
      <Text style={styles.caption}>{t("공개 닉네임")}</Text>
      <TextInput
        style={styles.field}
        value={displayName}
        maxLength={30}
        editable={!saving}
        onChangeText={setDisplayName}
        autoCorrect={false}
        accessibilityLabel={t("공개 닉네임")}
      />
      <Text style={styles.caption}>{t("기록을 나만 보기로 설정해도 다른 사람이 이 닉네임으로 나를 찾을 수 있어요.")}</Text>
      <Text style={styles.label}>{t("컬렉션 공개 범위")}</Text>
      {isMember && <Text style={styles.caption}>{t("영화 리스트와 티어표의 공개 범위는 각각 설정할 수 있어요.")}</Text>}
      <Choices labels={visibilityLabels} selected={visibility} disabled={saving} onSelect={setVisibility} />
      <Text style={styles.note} accessibilityLiveRegion="polite">{t(visibilityDescriptions[visibility])}</Text>
      <Action
        label={t("프로필 저장")}
        primary
        disabled={!changes || saving}
        onPress={confirmSave}
      />
    </View>
  );
}

function ProfileLists() {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { onOpenList, onOpenTier } = useAccount();
  const [open, setOpen] = useState<"lists" | "tiers">();
  return (
    <>
      <View style={styles.wrap}>
        <Action label={t("내 리스트")} selected={open === "lists"} onPress={() => setOpen(open === "lists" ? undefined : "lists")} />
        <Action label={t("내 티어표")} selected={open === "tiers"} onPress={() => setOpen(open === "tiers" ? undefined : "tiers")} />
      </View>
      {open === "lists" && (
        <Resource<FilmListSummary[]> path="/api/lists?view=summary">
          {lists => lists.length
            ? lists.map(item => (
              <Action key={item.id} label={item.title + " · " + t("{count}편", { count: item.itemCount })} onPress={() => onOpenList(item.id)} />
            ))
            : <Text style={styles.caption}>{t("아직 만든 리스트가 없어요.")}</Text>}
        </Resource>
      )}
      {open === "tiers" && (
        <Resource<TierListSummary[]> path="/api/tier-lists?summary=1">
          {tiers => tiers.length
            ? tiers.map(item => (
              <Action key={item.id} label={item.title + " · " + t("{count}편", { count: item.movieCount })} onPress={() => onOpenTier(item.id)} />
            ))
            : <Text style={styles.caption}>{t("아직 만든 티어표가 없어요.")}</Text>}
        </Resource>
      )}
    </>
  );
}

function RecordStatistics({ onCollection }: Pick<ProfileSummaryProps, "onCollection">) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { archive, ready, error, refresh } = useArchive();
  const records = useMemo(() => profileRecords(archive.logs), [archive.logs]);
  if (!ready && error) return <Action label={t("내 기록 다시 불러오기")} onPress={() => void refresh()} />;
  return (
    <View style={styles.row}>
      {(["rated", "reviews"] as const).map(key => (
        <Pressable
          key={key}
          style={[styles.card, styles.grow, { alignItems: "center", padding: 12 }]}
          accessibilityRole="button"
          disabled={!ready}
          onPress={() => onCollection(key === "reviews" ? "reviews" : "all")}
        >
          <Text style={styles.caption}>{key === "rated" ? t("평가한 영화") : t("작성한 리뷰")}</Text>
          <Text style={styles.title}>
            {ready ? (key === "rated" ? t("{count}편", { count: records[key].length }) : t("{count}개", { count: records[key].length })) : "—"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
