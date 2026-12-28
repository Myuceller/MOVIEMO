import { useState } from "react";
import { File } from "expo-file-system";
import { Alert, Share, Text, TextInput, View } from "react-native";
import {
  achievements, findAchievement, formatOwnershipPercent, summarizeAchievements,
  type AchievementCollection,
} from "@moviemo/domain";
import type { CollectionVisibility, FilmListSummary, OwnProfile, TierListSummary } from "@moviemo/types";
import { getProfileChanges } from "./model";
import { pickPhoto } from "./photo";
import { Resource, useAccount, useMutation } from "./requests";
import { Action, Avatar, Choices, confirmAction, Pager, SearchField, useSocialStyles } from "./ui";

const visibilityLabels: Record<CollectionVisibility, string> = {
  private: "나만 보기",
  friends: "친구만 보기",
  public: "전체 공개",
};

const visibilityDescriptions: Record<CollectionVisibility, string> = {
  private: "내 별점과 리뷰를 나만 볼 수 있어요.",
  friends: "수락한 친구가 내 별점과 리뷰를 볼 수 있어요.",
  public: "로그인하지 않은 사람도 지금까지 남긴 별점과 리뷰, 앞으로 남길 기록을 볼 수 있어요.",
};

interface ProfileEditorProps {
  profile: OwnProfile;
  showAchievements?: boolean;
}

export function ProfileEditor({ profile, showAchievements }: ProfileEditorProps) {
  const styles = useSocialStyles();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [visibility, setVisibility] = useState(profile.collectionVisibility);
  const [savedProfile, setSavedProfile] = useState(profile);
  const { origin } = useAccount();
  const [equippedTitle, setEquippedTitle] = useState(profile.equippedTitle);
  const [titlesVisible, setTitlesVisible] = useState(Boolean(showAchievements));
  const { save, saving } = useMutation();
  const changes = getProfileChanges(savedProfile, { displayName, collectionVisibility: visibility });

  async function shareProfile() {
    try {
      await Share.share({ message: origin + "/people/" + encodeURIComponent(profile.id) });
    } catch {
      Alert.alert("프로필 링크를 공유하지 못했어요.");
    }
  }

  async function saveProfile() {
    if (!changes) return;
    const updated = await save<OwnProfile>("/api/social", "PATCH", changes);
    if (!updated) return;
    setSavedProfile(updated);
    setDisplayName(updated.displayName);
    setVisibility(selected => selected === visibility ? updated.collectionVisibility : selected);
    Alert.alert("프로필을 저장했어요.");
  }

  function confirmSave() {
    if (!changes?.collectionVisibility || changes.collectionVisibility === "private") {
      void saveProfile();
      return;
    }
    Alert.alert("기록 공개 범위 변경", visibilityDescriptions[visibility] + " 이전 기록에도 적용돼요.", [
      { text: "취소", style: "cancel" },
      { text: "저장", onPress: saveProfile },
    ]);
  }

  async function changeAvatar() {
    const photo = await pickPhoto(false);
    if (!photo) return;
    const body = new FormData();
    // Expo fetch는 multipart 본문을 만들 때 파일의 bytes()를 읽는다.
    body.append("file", new File(photo.uri));
    const updated = await save<OwnProfile>("/api/profile/avatar", "POST", body);
    if (updated) setAvatarUrl(updated.avatarUrl);
  }

  async function removeAvatar() {
    const updated = await save<OwnProfile>("/api/profile/avatar", "DELETE");
    if (updated) setAvatarUrl(updated.avatarUrl);
  }

  return (
    <>
      <View style={styles.card}>
        <View style={styles.row}>
          <Avatar name={displayName || savedProfile.displayName} uri={avatarUrl} />
          <View style={styles.grow}>
            <Text style={styles.accent}>{findAchievement(equippedTitle).title}</Text>
            <Text style={styles.title}>{displayName || savedProfile.displayName}</Text>
          </View>
        </View>
        <View style={styles.wrap}>
          <Action label="사진 변경" disabled={saving} onPress={changeAvatar} />
          {!!avatarUrl && (
            <Action
              label="사진 삭제"
              disabled={saving}
              onPress={() => confirmAction("사진 삭제", "기본 프로필로 돌아갈까요?", removeAvatar)}
            />
          )}
        </View>
        <Text style={styles.caption}>공개 닉네임</Text>
        <TextInput
          style={styles.field}
          value={displayName}
          maxLength={30}
          editable={!saving}
          onChangeText={setDisplayName}
          autoCorrect={false}
          accessibilityLabel="공개 닉네임"
        />
        <Text style={styles.label}>컬렉션 공개 범위</Text>
        <Text style={styles.caption}>영화 리스트와 티어표의 공개 범위는 각각 설정할 수 있어요.</Text>
        <Choices labels={visibilityLabels} selected={visibility} disabled={saving} onSelect={setVisibility} />
        <Text style={styles.note} accessibilityLiveRegion="polite">{visibilityDescriptions[visibility]}</Text>
        <Action
          label="프로필 저장"
          primary
          disabled={!changes || saving}
          onPress={confirmSave}
        />
        {savedProfile.collectionVisibility === "public" && visibility === "public" && (
          <Action label="공개 프로필 링크 공유" onPress={shareProfile} disabled={saving} />
        )}
      </View>
      <Action
        label={titlesVisible ? "도전과제 닫기" : "도전과제 · 칭호 바꾸기"}
        onPress={() => setTitlesVisible(!titlesVisible)}
        selected={titlesVisible}
      />
      {titlesVisible && (
        <Resource<AchievementCollection> path="/api/achievements">
          {collection => <TitleGallery initial={collection} onEquipped={setEquippedTitle} />}
        </Resource>
      )}
      <ProfileLists />
    </>
  );
}

function ProfileLists() {
  const styles = useSocialStyles();
  const { onOpenList, onOpenTier } = useAccount();
  const [open, setOpen] = useState<"lists" | "tiers">();
  return (
    <>
      <View style={styles.wrap}>
        <Action label="내 리스트" selected={open === "lists"} onPress={() => setOpen(open === "lists" ? undefined : "lists")} />
        <Action label="내 티어표" selected={open === "tiers"} onPress={() => setOpen(open === "tiers" ? undefined : "tiers")} />
      </View>
      {open === "lists" && (
        <Resource<FilmListSummary[]> path="/api/lists?view=summary">
          {lists => lists.length
            ? lists.map(item => (
              <Action key={item.id} label={item.title + " · " + item.itemCount + "편"} onPress={() => onOpenList(item.id)} />
            ))
            : <Text style={styles.caption}>아직 만든 리스트가 없어요.</Text>}
        </Resource>
      )}
      {open === "tiers" && (
        <Resource<TierListSummary[]> path="/api/tier-lists?summary=1">
          {tiers => tiers.length
            ? tiers.map(item => (
              <Action key={item.id} label={item.title + " · " + item.movieCount + "편"} onPress={() => onOpenTier(item.id)} />
            ))
            : <Text style={styles.caption}>아직 만든 티어표가 없어요.</Text>}
        </Resource>
      )}
    </>
  );
}

function TitleGallery({ initial, onEquipped }: {
  initial: AchievementCollection;
  onEquipped: (id: string) => void;
}) {
  const styles = useSocialStyles();
  const { save, saving } = useMutation();
  const [collection, setCollection] = useState(initial);
  const [unlockedOnly, setUnlockedOnly] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { unlocked, total } = summarizeAchievements(collection);
  const progressById = new Map(collection.achievements.map(item => [item.id, item]));
  const matches = achievements.filter(title => {
    const progress = progressById.get(title.id);
    if (!progress || (unlockedOnly && !progress.unlockedAt)) return false;
    return (title.title + " " + title.condition).includes(query);
  });
  const pageSize = 12;
  const end = page * pageSize;

  async function equip(titleId: string) {
    const response = await save<AchievementCollection>("/api/achievements", "PUT", { titleId });
    if (response) {
      setCollection(response);
      onEquipped(response.equippedTitle);
    }
  }

  function search(text: string) {
    setQuery(text);
    setPage(1);
  }

  return (
    <>
      <Text style={styles.title}>도전과제 {unlocked} / {total}</Text>
      <SearchField placeholder="칭호나 조건으로 찾기" onSearch={search} />
      <Action
        label="획득한 칭호만"
        selected={unlockedOnly}
        onPress={() => {
          setPage(1);
          setUnlockedOnly(!unlockedOnly);
        }}
      />
      {!matches.length && <Text style={styles.caption}>조건에 맞는 칭호가 없어요.</Text>}
      {matches.slice(end - pageSize, end).map(title => {
        const progress = progressById.get(title.id);
        if (!progress) return null;
        const equipped = collection.equippedTitle === progress.id;
        const percent = formatOwnershipPercent(progress.holderCount, collection.population.totalMembers);
        return (
          <View style={styles.card} key={title.id}>
            <Text style={styles.title}>
              <Text style={{ color: title.color }}>{title.mark}　</Text>{title.title}
            </Text>
            <Text style={styles.note}>{title.condition}</Text>
            <Text style={styles.caption}>
              {progress.current} / {progress.target} · 전체 회원 중 {percent} 보유
            </Text>
            {!!progress.unlockedAt && (
              <Action
                label={equipped ? "장착 중" : "이 칭호 쓰기"}
                selected={equipped}
                disabled={saving || equipped}
                onPress={() => equip(title.id)}
              />
            )}
          </View>
        );
      })}
      <Pager page={page} hasNext={end < matches.length} onPage={setPage} />
    </>
  );
}
