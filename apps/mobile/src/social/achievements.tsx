import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import {
  Modal, Pressable, ScrollView, View,
} from "react-native";
import { Text, TextInput } from "../typography";
import {
  findAchievement, formatOwnershipPercent, summarizeAchievements,
  type AchievementCollection, type AchievementProgress,
} from "@moviemo/domain";
import { useAppearance } from "../appearance";
import { useArchive } from "../archive";
import { ApiError, requestJson } from "../native-api";
import { achievementCacheFor } from "./achievement-cache";
import {
  achievementProgressValue, filterTitles, hasCurrentCatalog, titleFilters, type TitleFilter,
} from "./profile-model";
import { useAccount, useMutation } from "./requests";
import { TitlePlaceholder } from "./placeholders";
import { Action, Avatar, IconButton, useSocialStyles } from "./ui";
import { AlertHost } from "../app-alert";

type Viewer = { avatarUrl: string | null; name: string };
const batchSize = 24;

function Preview({ avatarUrl, name, titleId }: Viewer & { titleId: string }) {
  return (
    <View style={{ alignSelf: "center", marginVertical: 25 }}>
      <Avatar name={name} uri={avatarUrl} titleId={titleId} size={96} />
    </View>
  );
}

function Progress({ progress, population }: { progress: AchievementProgress; population: number }) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const current = achievementProgressValue(progress);
  const percentage = Math.round(current / progress.target * 100);
  const ownership = formatOwnershipPercent(progress.holderCount, population);
  return (
    <View style={{ gap: 6 }}>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={t("달성 진행률")}
        accessibilityValue={{ min: 0, now: current, max: progress.target }}
        style={{ backgroundColor: colors.subtle, height: 5, borderRadius: 4 }}
      >
        <View style={{ width: `${percentage}%`, height: 5, borderRadius: 4, backgroundColor: "#cc935e" }} />
      </View>
      <Text style={[styles.caption, { textAlign: "center" }]}>
        {progress.unlockedAt ? t("달성 완료") : current + " / " + progress.target}
      </Text>
      <Text style={[styles.caption, { textAlign: "center", fontSize: 12 }]}>{t("회원의 {ownership}가 보유하고 있어요.", { ownership })}</Text>
    </View>
  );
}

function AchievementDetails({ progress, population, equipped, saving, viewer, onEquip, onClose }: {
  progress: AchievementProgress;
  population: number;
  equipped: boolean;
  saving: boolean;
  viewer: Viewer;
  onEquip: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const styles = useSocialStyles();
  const title = findAchievement(progress.id);
  const isGold = title.ornament?.metal === "gold";
  let action = t("아바타로 지정");
  if (!progress.unlockedAt) action = t("달성하면 장착할 수 있어요");
  if (equipped) action = t("현재 장착 중");
  if (saving) action = t("적용 중…");
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 20 }}>
        <View style={[styles.card, { maxHeight: "85%", width: "100%", maxWidth: 440, alignSelf: "center" }]}>
          <View style={styles.row}>
            <Text style={[styles.label, styles.grow]}>{t("{category} 도전과제", { category: t(title.category) })} · {t(title.ornament?.label ?? "")}</Text>
            <IconButton label={t("닫기")} icon="close" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
            <Preview {...viewer} titleId={progress.id} />
            {isGold && <Text style={[styles.accent, { textAlign: "center" }]}>{t("GOLDEN COLLECTION · 황금 칭호")}</Text>}
            <Text accessibilityRole="header" style={[styles.title, { textAlign: "center" }]}>{t(title.title)}</Text>
            <Text style={[styles.note, { textAlign: "center" }]}>{t(title.description)}</Text>
            <View style={styles.card}>
              <Text style={styles.caption}>{t("달성 조건")}</Text>
              <Text style={styles.label}>{t(title.condition)}</Text>
              <Progress progress={progress} population={population} />
            </View>
            {!!progress.unlockedAt && (
              <Text style={[styles.caption, { textAlign: "center" }]}>
                {t("{date} 획득", { date: new Date(progress.unlockedAt).toLocaleDateString(locale, { timeZone: "Asia/Seoul" }) })}
              </Text>
            )}
            <Action primary label={action} disabled={saving || !progress.unlockedAt || equipped} onPress={onEquip} />
          </ScrollView>
        </View>
      </View>
      <AlertHost />
    </Modal>
  );
}

export function TitleGallery({ userId, onEquipped, ...viewer }: Viewer & {
  userId: string;
  onEquipped: (id: string) => void;
}) {
  const { t } = useI18n();
  const styles = useSocialStyles();
  const { origin, token } = useAccount();
  const { archive, refresh } = useArchive();
  const focused = useIsFocused();
  const cache = achievementCacheFor(refresh, userId, archive.logs);
  const [result, setResult] = useState<{
    cache: typeof cache;
    collection?: AchievementCollection;
    error?: string;
  }>(() => ({ cache, collection: cache.read()?.data }));
  const { collection, error } = result.cache === cache ? result : {};
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!focused) return;
    const controller = new AbortController();
    const { signal } = controller;
    void cache.load(
      () => requestJson<AchievementCollection>(origin, "/api/achievements", token, { signal }),
      signal,
    ).then(data => {
      if (data && !signal.aborted) setResult({ cache, collection: cache.read()?.data ?? data });
    }).catch(error => {
      if (signal.aborted) return;
      const denied = error instanceof ApiError && (error.status === 401 || error.status === 403);
      if (denied) cache.remember(null);
      setResult({
        cache,
        collection: cache.read()?.data,
        error: denied ? t("계정을 다시 연결해 주세요.") : t("도전과제를 불러오지 못했어요."),
      });
    });
    return () => controller.abort();
  }, [cache, origin, token, focused, attempt, t]);

  function handleEquip(data: AchievementCollection) {
    cache.remember(data);
    setResult({ cache, collection: data });
    if (hasCurrentCatalog(data)) onEquipped(data.equippedTitle);
  }

  return (
    <>
      {!!error && (
        <View style={styles.center}>
          <Text accessibilityRole="alert" style={styles.caption}>{error}</Text>
          <Action label={t("다시 시도")} onPress={() => {
            setResult({ cache, collection: cache.read()?.data });
            setAttempt(count => count + 1);
          }} />
        </View>
      )}
      {!collection && !error && <TitlePlaceholder />}
      {collection && <GalleryContent {...viewer} collection={collection} onEquip={handleEquip} />}
    </>
  );
}

function GalleryContent({ collection, onEquip, ...viewer }: Viewer & {
  collection: AchievementCollection;
  onEquip: (data: AchievementCollection) => void;
}) {
  const { t, locale } = useI18n();
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const { save, saving } = useMutation();
  const [filter, setFilter] = useState<TitleFilter>("전체");
  const [selectedId, setSelectedId] = useState<string>();
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(batchSize);
  const [notice, setNotice] = useState("");
  if (!hasCurrentCatalog(collection)) {
    return <Text accessibilityRole="alert" style={styles.note}>{t("도전과제가 변경됐어요. 앱을 업데이트한 후 다시 확인해 주세요.")}</Text>;
  }
  const { unlocked, total } = summarizeAchievements(collection);
  const matches = filterTitles(collection, filter, query, t);
  const selected = collection.achievements.find(item => item.id === selectedId);
  const population = collection.population.totalMembers;

  async function equip(progress: AchievementProgress) {
    if (!progress.unlockedAt || progress.id === collection.equippedTitle || saving) return;
    const result = await save<AchievementCollection>("/api/achievements", "PUT", { titleId: progress.id });
    if (!result) return;
    onEquip(result);
    setSelectedId(undefined);
    if (!hasCurrentCatalog(result)) return;
    setNotice(t("{title} 아바타를 지정했어요.", { title: t(findAchievement(result.equippedTitle).title) }));
  }

  return (
    <>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text style={styles.caption}>MY SCENE COLLECTION</Text>
          <Text style={styles.title}>{t("기록이 나의 모습이 돼요.")}</Text>
        </View>
        <Text accessibilityLabel={t("{total}개 중 {unlocked}개 획득", { total, unlocked })} style={styles.title}>{unlocked} / {total}</Text>
      </View>
      <View style={[styles.card, styles.row]}>
        <Avatar name={viewer.name} uri={viewer.avatarUrl} titleId={collection.equippedTitle} size={66} />
        <View style={styles.grow}>
          <Text style={styles.caption}>{t("지금 장착한 칭호")}</Text>
          <Text style={styles.title}>{t(findAchievement(collection.equippedTitle).title)}</Text>
          <Text style={styles.caption}>{t("내 사진은 그대로, 취향을 더해요.")}</Text>
        </View>
      </View>
      <TextInput
        style={styles.field}
        value={query}
        accessibilityLabel={t("도전과제 찾기")}
        placeholder={t("칭호, 장르, 달성 조건 검색")}
        placeholderTextColor={colors.muted}
        clearButtonMode="while-editing"
        onChangeText={value => {
          setQuery(value);
          setVisibleCount(batchSize);
        }}
      />
      <View style={styles.wrap}>
        {titleFilters.map(option => (
          <Action
            key={option}
            label={t(option)}
            selected={option === filter}
            onPress={() => {
              setFilter(option);
              setVisibleCount(batchSize);
            }}
          />
        ))}
      </View>
      {!!notice && <Text accessibilityLiveRegion="polite" style={styles.accent}>{notice}</Text>}
      <Text style={styles.caption}>
        {matches.length ? t("{count}개 도전과제 · {visible}개 표시", { count: matches.length, visible: Math.min(visibleCount, matches.length) }) : t("조건에 맞는 도전과제가 없어요.")}
      </Text>
      <View style={[styles.wrap, { alignItems: "stretch", justifyContent: "space-between", rowGap: 12 }]}>
        {matches.slice(0, visibleCount).map(({ title, progress }) => {
          const equipped = collection.equippedTitle === title.id;
          const status = equipped ? t("장착 중") : progress.unlockedAt ? t("획득") : t("미획득");
          return (
            <Pressable
              key={title.id}
              style={[styles.card, { width: "48.5%", padding: 12 }, equipped && { borderColor: colors.accent }]}
              accessibilityRole="button"
              accessibilityLabel={t("{title}, {status}, {condition}, 상세 보기", { title: t(title.title), status, condition: t(title.condition) })}
              onPress={() => setSelectedId(title.id)}
            >
              <Text style={styles.caption}>{status}</Text>
              <View style={[{ alignSelf: "center", marginVertical: 10 }, !progress.unlockedAt && styles.dim]}>
                <Avatar name={viewer.name} uri={viewer.avatarUrl} titleId={title.id} size={64} animate={false} />
              </View>
              <Text style={[styles.label, { textAlign: "center" }]}>{t(title.title)}</Text>
              <Text style={[styles.caption, { textAlign: "center", flexGrow: 1 }]}>{t(title.condition)}</Text>
              <Progress progress={progress} population={population} />
            </Pressable>
          );
        })}
      </View>
      {visibleCount < matches.length && (
        <Action label={t("도전과제 더 보기 ({count}개 남음)", { count: matches.length - visibleCount })} onPress={() => setVisibleCount(count => count + batchSize)} />
      )}
      <Text style={styles.caption}>
        {t("같은 영화는 한 편으로 집계해요. 캘린더와 재관람은 서로 다른 관람일로 계산하고 미래 관람일은 제외해요. 획득한 칭호는 기록을 수정해도 유지돼요.")}</Text>
      <Text style={styles.caption}>
        {t("보유율은 프로필을 만든 회원 중 획득이 확인된 회원의 비율이에요. 장착 여부와는 무관해요.")}{" "}
        {t("{date} 집계 (한국 시간)", { date: new Date(collection.population.calculatedAt).toLocaleString(locale, { timeZone: "Asia/Seoul" }) })}
      </Text>
      {selected && (
        <AchievementDetails
          progress={selected}
          equipped={selected.id === collection.equippedTitle}
          population={population}
          saving={saving}
          viewer={viewer}
          onEquip={() => equip(selected)}
          onClose={() => setSelectedId(undefined)}
        />
      )}
    </>
  );
}
