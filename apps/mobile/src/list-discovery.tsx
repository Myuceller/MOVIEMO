import { useEffect, useState, type ReactNode } from "react";
import { Alert, FlatList, Image, Pressable, ScrollView, Text, View } from "react-native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type {
  AwardCompetition, DiscoveryList, DiscoveryListDetail, DiscoveryListItem, DiscoveryOverview, FilmList,
} from "@moviemo/types";
import { useArchive } from "./archive";
import { useAuth } from "./auth";
import {
  competitionPath, discoveryPath, fetchListExposure, filterByViewing, listPath, listsForSection,
  setListExposure, withDeviceViewings,
  type ListSection, type ViewingFilter,
} from "./list-discovery-model";
import type { AppRoutes } from "./navigation";
import { watchedPercentage } from "./list-model";
import { ApiError } from "./native-api";
import { AccountBoundary } from "./social";
import { Resource, useAccount, useMutation } from "./social/requests";
import { SafetyActions } from "./social/safety";
import { Action, Choices, MovieRow, confirmAction, useSocialStyles } from "./social/ui";

interface ExposureProps {
  list: FilmList;
  token: string;
  saving: boolean;
  onSavingChange: (saving: boolean) => void;
}

export function ListExposure({ list, token, saving, onSavingChange }: ExposureProps) {
  const styles = useSocialStyles();
  const { origin } = useArchive();
  const [listed, setListed] = useState<boolean>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchListExposure(origin, token, list.id, controller.signal)
      .then(exposure => {
        if (controller.signal.aborted) return;
        setFailed(false);
        setListed(exposure.listed);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [origin, token, list.id, attempt]);

  async function toggleExposure() {
    if (listed === undefined || saving) return;
    onSavingChange(true);
    try {
      const exposure = await setListExposure(origin, token, list.id, {
        listed: !listed,
        revision: list.revision,
      });
      setListed(exposure.listed);
    } catch (error) {
      Alert.alert("소개 설정을 변경하지 못했어요", error instanceof ApiError ? error.message : "연결 상태를 확인해 주세요.");
    } finally {
      onSavingChange(false);
    }
  }

  function retryExposure() {
    setListed(undefined);
    setFailed(false);
    setAttempt(previous => previous + 1);
  }

  if (failed) {
    return (
      <View style={styles.card}>
        <Text style={styles.note}>소개 설정을 불러오지 못했어요.</Text>
        <Action label="다시 확인" onPress={retryExposure} />
      </View>
    );
  }

  const label = listed ? "소개 취소" : "발견에 이 리스트 소개하기";
  const notice = listed
    ? "소개를 취소하면 다른 사람의 저장 목록에서도 사라져요."
    : "무비모 회원 리스트에 올라가고 누구나 닉네임과 영화별 메모를 볼 수 있어요.";
  return (
    <View style={styles.card}>
      <Text style={styles.note}>{notice}</Text>
      <Action
        label={listed === undefined ? "소개 설정 확인 중" : label}
        disabled={saving || listed === undefined}
        onPress={() => confirmAction(label, notice, toggleExposure, listed ? "destructive" : "default")}
      />
    </View>
  );
}

interface ListDiscoveryProps {
  navigation: NativeStackNavigationProp<AppRoutes, "Lists">;
  discoveryId?: string;
  children: ReactNode;
}

export function ListDiscovery({ navigation, discoveryId, children }: ListDiscoveryProps) {
  const { origin } = useArchive();
  return (
    <AccountBoundary
      origin={origin}
      onMovie={id => navigation.push("Movie", { id })}
      onOpenList={id => navigation.push("Lists", { kind: "lists", id })}
      onOpenTier={id => navigation.push("Lists", { kind: "tier-lists", id })}
    >
      {discoveryId ? (
        <Resource<DiscoveryListDetail> path={listPath(discoveryId)} memberTokenOnly refreshWhileVisible>
          {list => (
            <ListDetail
              list={list}
              onCategory={categoryId => navigation.setParams({ discoveryId: categoryId })}
            />
          )}
        </Resource>
      ) : (
        <Browser onOpen={id => navigation.push("Lists", { kind: "lists", discoveryId: id })}>
          {children}
        </Browser>
      )}
    </AccountBoundary>
  );
}

type Section = ListSection | "mine";
const sections: Record<Section, string> = {
  award: "수상작", director: "감독", members: "회원", mine: "내 리스트", saved: "저장", recommended: "추천",
};

function Browser({ onOpen, children }: { onOpen: (id: string) => void; children: ReactNode }) {
  const styles = useSocialStyles();
  const { isMember } = useAccount();
  const { openLogin } = useAuth();
  const { saving } = useArchive();
  const [section, setSection] = useState<Section>("award");
  const needsAccount = !isMember && ["mine", "saved", "recommended"].includes(section);

  function renderSection() {
    if (needsAccount) {
      return (
        <View style={styles.center}>
          <Text style={styles.note}>계정을 연결하면 리스트를 만들고 저장하거나 내 취향에 맞는 추천을 받을 수 있어요.</Text>
          <Action primary label="계정 연결하기" disabled={saving} onPress={openLogin} />
        </View>
      );
    }
    if (section === "mine") return children;
    return (
      <Resource<DiscoveryOverview> path={discoveryPath} memberTokenOnly refreshWhileVisible>
        {overview => (
          <FlatList
            key={section}
            contentContainerStyle={styles.content}
            data={listsForSection(overview, section)}
            ListEmptyComponent={
              <Text style={styles.note}>
                {section === "members" && overview.membersUnavailable
                  ? "회원 리스트를 불러오지 못했어요. 잠시 후 다시 확인해 주세요."
                  : "아직 표시할 리스트가 없어요."}
              </Text>
            }
            renderItem={({ item }) => <ListCard list={item} onOpen={onOpen} />}
          />
        )}
      </Resource>
    );
  }

  return (
    <View style={styles.page}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 10 }}
      >
        <Choices labels={sections} selected={section} onSelect={setSection} />
      </ScrollView>
      {renderSection()}
    </View>
  );
}

function ListCard({ list, onOpen }: { list: DiscoveryList; onOpen: (id: string) => void }) {
  const styles = useSocialStyles();
  const { isMember } = useAccount();
  return (
    <Pressable accessibilityRole="button" style={styles.card} onPress={() => onOpen(list.id)}>
      <Text style={styles.title}>{list.title}</Text>
      <Text style={styles.caption}>
        {list.ownerName} · {list.itemCount}편
        {isMember && " · " + list.watchedCount + "편 관람 (" + watchedPercentage(list.watchedCount, list.itemCount) + "%)"}
        {list.saved && " · 저장됨"}
      </Text>
      <View style={styles.wrap}>
        {list.posters.map((poster, index) => poster.poster.startsWith("https://") && (
          <Image key={poster.id + "-" + index} source={{ uri: poster.poster }} style={styles.poster} />
        ))}
      </View>
      {!!list.description && <Text numberOfLines={2} style={styles.note}>{list.description}</Text>}
    </Pressable>
  );
}

function Bookmark({ list }: { list: DiscoveryList }) {
  const { isMember } = useAccount();
  const { openLogin } = useAuth();
  const { saving: savingArchive } = useArchive();
  const { save, saving } = useMutation();
  const [saved, setSaved] = useState(list.saved);

  function toggleBookmark() {
    const body = { saved: !saved };
    void save(listPath(list.id) + "/saved", "PUT", body, () => setSaved(body.saved));
  }

  if (!isMember) return <Action label="계정 연결하고 저장하기" disabled={savingArchive} onPress={openLogin} />;
  return <Action label={saved ? "저장 취소" : "리스트 저장"} primary={!saved} disabled={saving} onPress={toggleBookmark} />;
}

function ListDetail({ list, onCategory }: { list: DiscoveryListDetail; onCategory: (id: string) => void }) {
  const styles = useSocialStyles();
  const { isMember } = useAccount();
  const { archive } = useArchive();
  const [filter, setFilter] = useState<ViewingFilter>("all");
  const items = isMember ? list.items : withDeviceViewings(list.items, archive.logs);
  const watchedCount = items.filter(item => item.watched).length;
  return (
    <FlatList
      contentContainerStyle={styles.content}
      data={filterByViewing(items, filter)}
      keyExtractor={item => [item.movie.id, item.awardYear, item.awardEdition].join("-")}
      ListHeaderComponent={
        <View style={styles.stack}>
          <Text style={styles.heading}>{list.title}</Text>
          <Text style={styles.caption}>{list.ownerName} · {items.length}편 중 {watchedCount}편 관람 · {watchedPercentage(watchedCount, items.length)}%</Text>
          {!!list.description && <Text style={styles.note}>{list.description}</Text>}
          {list.ownerId && (
            <SafetyActions name={list.ownerName} target={{ targetType: "profile", targetUserId: list.ownerId }} />
          )}
          {list.award && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
              {list.award.categories.map(category => (
                <Action
                  key={category.id}
                  label={category.label + " " + category.itemCount}
                  selected={category.id === list.id}
                  onPress={() => onCategory(category.id)}
                />
              ))}
            </ScrollView>
          )}
          {list.unlinkedWinners?.map(winner => (
            <Text style={styles.caption} key={winner.title + winner.awardYear}>
              {winner.awardYear}년 수상 · {winner.title} (영화 정보 미등록)
            </Text>
          ))}
          <Bookmark key={String(list.saved)} list={list} />
          <Choices<ViewingFilter>
            labels={{ all: "전체", watched: "본 영화", unseen: "안 본 영화" }}
            selected={filter}
            onSelect={setFilter}
          />
        </View>
      }
      ListEmptyComponent={<Text style={styles.note}>조건에 맞는 영화가 없어요.</Text>}
      renderItem={({ item }) => <DiscoveryMovie item={item} list={list} />}
    />
  );
}

function DiscoveryMovie({ item, list }: { item: DiscoveryListItem; list: DiscoveryList }) {
  const styles = useSocialStyles();
  const { onMovie } = useAccount();
  const { archive, ready, saving, toggleWatchlist } = useArchive();
  const [expanded, setExpanded] = useState(false);
  const watchlisted = archive.watchlist.includes(item.movie.id);
  const competitionLabel = list.award?.competitionLabel;
  const detail = [
    item.awardYear && item.awardYear + "년 수상",
    item.watched && "관람",
    item.rating !== null && "★ " + item.rating.toFixed(1),
  ].filter(Boolean).join(" · ");
  return (
    <View style={styles.card}>
      <MovieRow movie={item.movie} onPress={onMovie} detail={detail} />
      {!!item.note && <Text style={styles.note}>{item.note}</Text>}
      <View style={styles.wrap}>
        {!item.watched && (
          <Action
            label={watchlisted ? "찜 해제" : "찜하기"}
            disabled={!ready || saving}
            selected={watchlisted}
            onPress={() => void toggleWatchlist(item.movie)}
          />
        )}
        {competitionLabel && item.competitionKey && (
          <Action
            label={competitionLabel + (expanded ? " 닫기" : " 보기")}
            onPress={() => setExpanded(!expanded)}
          />
        )}
      </View>
      {expanded && item.competitionKey && (
        <Resource<AwardCompetition> path={competitionPath(list.id, item.competitionKey)} memberTokenOnly>
          {competition => competition.items.flatMap(entry => [entry, entry.secondPart]).map((movie, index) => {
            if (!movie) return null;
            const title = movie.title + (movie.won ? " · 수상" : "");
            const movieId = movie.movieId;
            if (!movieId) return <Text key={index} style={styles.caption}>{title}</Text>;
            return <Action key={index} label={title} onPress={() => onMovie(movieId)} />;
          })}
        </Resource>
      )}
    </View>
  );
}
