import { useI18n } from "@moviemo/i18n/client";
import { useMemo, useState } from "react";
import { File } from "expo-file-system";
import { Share, View } from "react-native";
import { Text, TextInput } from "../typography";
import { FeedbackButton } from "../press-feedback";
import { findAchievement, withExpectedSharing } from "@moviemo/domain";
import type { FilmListSummary, OwnProfile, TierListSummary } from "@moviemo/types";
import { useArchive } from "../archive";
import { TitleGallery } from "./achievements";
import { profileRecords } from "./profile-model";
import { describeSharedFields, getProfileChanges, getVisibilityDraft, type VisibilityDraft } from "./model";
import { pickPhoto } from "./photo";
import { Resource, useAccount, useMutation, useSocialRefresh } from "./requests";
import { Action, Avatar, confirmAction, useSocialStyles } from "./ui";
import { confirmProfileSave, useVisibilityLabels, VisibilityFields } from "./visibility";
import { showAlert } from "../app-alert";

export function VisibilityLine({ profile }: { profile?: OwnProfile }) {
  const { userId } = useAccount();
  const { refresh, revision } = useSocialRefresh();
  function renderEditor(current: OwnProfile) {
    // 다른 기기에서 공개 설정을 바꿨다면 이전에 열어 둔 편집 상태로 덮어쓰지 않는다.
    const key = [current.id, current.collectionVisibility, current.shareRatings, current.shareReviews].join("/");
    return <VisibilityEditor key={key} profile={current} onChange={refresh} />;
  }
  if (profile && userId === profile.id) return renderEditor(profile);
  return (
    <Resource<OwnProfile> key={revision} path="/api/profile" placeholder={<View style={{ height: 44 }} />}>
      {renderEditor}
    </Resource>
  );
}

function VisibilityEditor({ profile, onChange }: { profile: OwnProfile; onChange: () => void }) {
  const visibilityLabels = useVisibilityLabels();
  const { t } = useI18n();
  const styles = useSocialStyles();
  const [draft, setDraft] = useState<VisibilityDraft | null>(null);
  const { save, saving } = useMutation();
  const changes = draft && getProfileChanges(profile, { displayName: profile.displayName, ...draft });

  async function saveVisibility() {
    if (!changes) return;
    const body = withExpectedSharing(profile, changes);
    const updated = await save<OwnProfile>("/api/social", "PATCH", body);
    if (updated) {
      setDraft(null);
      onChange();
    }
  }

  return (
    <>
      <FeedbackButton
        accessibilityRole="button"
        accessibilityState={{ expanded: !!draft, disabled: saving }}
        disabled={saving}
        onPress={() => setDraft(draft ? null : getVisibilityDraft(profile))}
        style={[styles.row, { minHeight: 44 }]}
      >
        <Text style={styles.caption}>{t("내 기록 공개")}</Text>
        <Text style={[styles.label, styles.grow]}>
          {visibilityLabels[profile.collectionVisibility]}
          {profile.collectionVisibility !== "private" && " · " + describeSharedFields(getVisibilityDraft(profile), t)}
        </Text>
        <Text style={styles.title}>{draft ? "⌄" : "›"}</Text>
      </FeedbackButton>
      {draft && (
        <View style={styles.card}>
          <Text style={styles.label}>{t("내 기록 공개 범위")}</Text>
          <VisibilityFields profile={profile} draft={draft} saving={saving} onChange={setDraft} />
          <Action
            primary
            label={t("저장")}
            disabled={!changes || saving}
            onPress={() => confirmProfileSave(draft, changes, saveVisibility, t)}
          />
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
  const { origin, userId } = useAccount();
  const [equippedTitle, setEquippedTitle] = useState(profile.equippedTitle);

  async function shareProfile() {
    try {
      await Share.share({ message: origin + "/people/" + encodeURIComponent(profile.id) });
    } catch {
      showAlert(t("프로필 링크를 공유하지 못했어요."));
    }
  }

  if (showAchievements && userId) {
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
            <Text style={styles.caption}>
              {visibilityLabels[profile.collectionVisibility]}
              {profile.collectionVisibility !== "private" && " · " + describeSharedFields(getVisibilityDraft(profile), t)}
            </Text>
          </View>
        </View>
        <RecordStatistics onCollection={onCollection} />
        {profile.collectionVisibility === "public" && (
          <Action label={t("공개 프로필 링크 공유")} onPress={shareProfile} />
        )}
      </View>
      {userId && <ProfileLists />}
    </>
  );
}

export function ProfileEditor({ profile }: { profile: OwnProfile }) {
  const { t } = useI18n();
  const { userId } = useAccount();
  const styles = useSocialStyles();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [visibility, setVisibility] = useState(() => getVisibilityDraft(profile));
  const [savedProfile, setSavedProfile] = useState(profile);
  const { refresh } = useSocialRefresh();
  const { save, saving } = useMutation();
  const changes = getProfileChanges(savedProfile, { displayName, ...visibility });

  async function saveProfile() {
    if (!changes) return;
    const body = withExpectedSharing(savedProfile, changes);
    const updated = await save<OwnProfile>("/api/social", "PATCH", body);
    if (!updated) return;
    setSavedProfile(updated);
    setDisplayName(updated.displayName);
    setVisibility(getVisibilityDraft(updated));
    refresh();
    showAlert(t("프로필을 저장했어요."));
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

  async function applySavedPhoto(sourceId: string) {
    const updated = await save<OwnProfile>("/api/profile/avatar", "PATCH", { sourceId });
    if (!updated) return;
    setAvatarUrl(updated.avatarUrl);
    refresh();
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
      {userId && (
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
      {profile.savedAvatars?.map(photo => (
        <View key={photo.sourceId} style={styles.row}>
          <Avatar name={displayName} uri={photo.url} size={48} />
          <Action disabled={saving} label={t("연결 전 사진 사용")}
            onPress={() => confirmAction(t("연결 전 사진 사용"), t("현재 사진을 이 사진으로 교체할까요?"), () => applySavedPhoto(photo.sourceId))} />
        </View>
      ))}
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
      <VisibilityFields profile={savedProfile} draft={visibility} saving={saving} onChange={setVisibility} />
      <Action
        label={t("프로필 저장")}
        primary
        disabled={!changes || saving}
        onPress={() => confirmProfileSave(visibility, changes, saveProfile, t)}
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
        <FeedbackButton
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
        </FeedbackButton>
      ))}
    </View>
  );
}
