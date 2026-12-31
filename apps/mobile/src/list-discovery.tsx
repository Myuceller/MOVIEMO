import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState, type ReactNode } from "react";
import { FlatList, ScrollView, View, useWindowDimensions } from "react-native";
import { Text } from "./typography";
import { FeedbackButton } from "./press-feedback";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type {
  AwardCompetition, DiscoveryList, DiscoveryListDetail, DiscoveryListItem, FilmList,
} from "@moviemo/types";
import { useArchive } from "./archive";
import { Poster } from "./archive/components";
import { useAuth } from "./auth";
import { ListBrowser } from "./list-browser";
import {
  competitionPath, discoveryListTitle, discoveryMoviePage, fetchListExposure, listPath, setListExposure, withDeviceViewings,
  type ListViewOptions, type ViewingFilter,
} from "./list-discovery-model";
import type { AppRoutes } from "./navigation";
import { watchedPercentage } from "./list-model";
import { ApiError } from "./native-api";
import { AccountBoundary } from "./social";
import { Resource, useAccount, useMutation } from "./social/requests";
import { SafetyActions } from "./social/safety";
import { Action, Choices, MovieRow, confirmAction, useSocialStyles } from "./social/ui";
import { showAlert } from "./app-alert";

interface ExposureProps {
  list: FilmList;
  token: string;
  saving: boolean;
  onSavingChange: (saving: boolean) => void;
}

export function ListExposure({ list, token, saving, onSavingChange }: ExposureProps) {
  const { t } = useI18n();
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
      showAlert(t("소개 설정을 변경하지 못했어요"), error instanceof ApiError ? error.message : t("연결 상태를 확인해 주세요."));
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
        <Text style={styles.note}>{t("소개 설정을 불러오지 못했어요.")}</Text>
        <Action label={t("다시 확인")} onPress={retryExposure} />
      </View>
    );
  }

  const label = listed ? t("소개 취소") : t("발견에 이 리스트 소개하기");
  const notice = listed
    ? t("소개를 취소하면 다른 사람의 저장 목록에서도 사라져요.")
    : t("무비모 회원 리스트에 올라가고 누구나 닉네임과 영화별 메모를 볼 수 있어요.");
  return (
    <View style={styles.card}>
      <Text style={styles.note}>{notice}</Text>
      <Action
        label={listed === undefined ? t("소개 설정 확인 중") : label}
        disabled={saving || listed === undefined}
        onPress={() => confirmAction(label, notice, toggleExposure, listed ? "destructive" : "default")}
      />
    </View>
  );
}

interface ListDiscoveryProps {
  navigation: NativeStackNavigationProp<AppRoutes, "Lists">;
  discoveryId?: string;
  browseLists?: boolean;
  children: ReactNode;
}

export function ListDiscovery({ navigation, discoveryId, browseLists, children }: ListDiscoveryProps) {
  const { origin } = useArchive();
  return (
    <AccountBoundary
      origin={origin}
      onMovie={id => navigation.push("Movie", { id })}
      onOpenList={id => navigation.push("Lists", { kind: "lists", id })}
      onOpenTier={id => navigation.push("Lists", { kind: "tier-lists", id })}
    >
      {discoveryId ? (
        <DetailResource key={discoveryId} id={discoveryId}
          onCategory={categoryId => navigation.setParams({ discoveryId: categoryId })} />
      ) : (
        <ListBrowser browseLists={browseLists} onOpen={id => navigation.push("Lists", { kind: "lists", discoveryId: id })}>
          {children}
        </ListBrowser>
      )}
    </AccountBoundary>
  );
}

interface DetailProps {
  onCategory: (id: string) => void;
}

function DetailResource({ id, onCategory }: DetailProps & { id: string }) {
  // 접근 권한을 다시 확인하는 동안 영화·메모는 지우고, 선택한 조건만 유지한다.
  const [options, setOptions] = useState<ListViewOptions>({
    filter: "all", decade: 0, order: "original", layout: "row", page: 1,
  });
  return (
    <Resource<DiscoveryListDetail> path={listPath(id)} refreshWhileVisible revalidateAccess>
      {list => <ListDetail list={list} options={options} onChange={setOptions} onCategory={onCategory} />}
    </Resource>
  );
}

function Bookmark({ list }: { list: DiscoveryList }) {
  const { t } = useI18n();
  const { isMember } = useAccount();
  const { openLogin } = useAuth();
  const { saving: savingArchive } = useArchive();
  const { save, saving } = useMutation();
  const [saved, setSaved] = useState(list.saved);

  function toggleBookmark() {
    const body = { saved: !saved };
    void save(listPath(list.id) + "/saved", "PUT", body, () => setSaved(body.saved));
  }

  if (!isMember) return <Action label={t("계정 연결하고 저장하기")} disabled={savingArchive} onPress={openLogin} />;
  return <Action label={saved ? t("저장 취소") : t("리스트 저장")} primary={!saved} disabled={saving} onPress={toggleBookmark} />;
}

interface ListDetailProps extends DetailProps {
  list: DiscoveryListDetail;
  options: ListViewOptions;
  onChange: (options: ListViewOptions) => void;
}

function ListDetail({ list, onCategory, options, onChange }: ListDetailProps) {
  const styles = useSocialStyles();
  const { userId } = useAccount();
  const { archive } = useArchive();
  const { t } = useI18n();
  const items = userId ? list.items : withDeviceViewings(list.items, archive.logs);
  const { watched, decades, matchingCount, pageItems, page, totalPages } = discoveryMoviePage(items, options);
  const posters = options.layout === "poster";
  const pagination = totalPages > 1 ? (
    <PageControls page={page} total={totalPages} onSelect={next => onChange({ ...options, page: next })} />
  ) : undefined;
  return (
    <FlatList
      key={options.layout + "-" + page}
      contentContainerStyle={styles.content}
      data={pageItems}
      numColumns={posters ? 2 : 1}
      columnWrapperStyle={posters ? { gap: 12 } : undefined}
      keyExtractor={item => [item.movie.id, item.awardYear, item.awardEdition].join("-")}
      ListHeaderComponent={
        <View style={styles.stack}>
          <Text style={styles.heading}>{discoveryListTitle(list, t)}</Text>
          <Text style={styles.caption}>
            {list.kind === "member" ? list.ownerName : t(list.ownerName)} · {t("{total}편 중 {watched}편 관람", { total: items.length, watched })}
            {" · "}{watchedPercentage(watched, items.length)}%
          </Text>
          {!!list.description && <Text style={styles.note}>{list.kind === "member" ? list.description : t(list.description)}</Text>}
          {list.ownerId && (
            <SafetyActions name={list.ownerName} target={{ targetType: "profile", targetUserId: list.ownerId }} />
          )}
          {list.award && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
              {list.award.categories.map(category => (
                <Action
                  key={category.id}
                  label={t(category.label) + " " + category.itemCount}
                  selected={category.id === list.id}
                  onPress={() => onCategory(category.id)}
                />
              ))}
            </ScrollView>
          )}
          {list.unlinkedWinners?.map(winner => (
            <Text style={styles.caption} key={winner.title + winner.awardYear}>
              {t("{year}년 수상 · {title} (영화 정보 미등록)", { year: winner.awardYear, title: winner.title })}
            </Text>
          ))}
          <Bookmark key={String(list.saved)} list={list} />
          <Choices<ViewingFilter>
            labels={{ all: t("전체"), watched: t("본 영화"), unseen: t("안 본 영화") }}
            selected={options.filter}
            onSelect={filter => onChange({ ...options, filter, page: 1 })}
          />
          {(decades.length > 1 || !!options.decade) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
              <Action label={list.award ? t("전체 수상 연대") : t("전체 개봉 연대")} selected={!options.decade}
                onPress={() => onChange({ ...options, decade: 0, page: 1 })} />
              {decades.map(decade => (
                <Action key={decade} label={t("{decade}년대", { decade })} selected={options.decade === decade}
                  onPress={() => onChange({ ...options, decade, page: 1 })} />
              ))}
            </ScrollView>
          )}
          <Choices<ListViewOptions["order"]> labels={{ original: t("기본 순서"), year: t("최신 개봉순"), rating: t("내 별점순") }}
            selected={options.order} onSelect={order => onChange({ ...options, order, page: 1 })} />
          <View style={styles.wrap}>
            <Choices<ListViewOptions["layout"]> labels={{ row: t("목록"), poster: t("포스터") }}
              selected={options.layout} onSelect={layout => onChange({ ...options, layout })} />
            <Text style={styles.caption}>{t("{count}편", { count: matchingCount })}{totalPages > 1 && " · " + t("{page}/{total}쪽", { page, total: totalPages })}</Text>
          </View>
          {pagination}
        </View>
      }
      ListEmptyComponent={<Text style={styles.note}>{t("조건에 맞는 영화가 없어요.")}</Text>}
      renderItem={({ item }) => <DiscoveryMovie item={item} list={list} poster={posters} />}
      ListFooterComponent={pagination}
    />
  );
}

function PageControls({ page, total, onSelect }: { page: number; total: number; onSelect: (page: number) => void }) {
  const styles = useSocialStyles();
  const { t } = useI18n();
  const { fontScale } = useWindowDimensions();
  const buttonWidth = Math.max(44, 16 + fontScale * String(total).length * 11);
  return (
    <View style={styles.row}>
      <Action label={t("이전")} disabled={page === 1} onPress={() => onSelect(page - 1)} />
      <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}
        contentOffset={{ x: Math.max(0, page - 2) * (buttonWidth + styles.row.gap), y: 0 }}>
        {Array.from({ length: total }, (_, index) => (
          <FeedbackButton key={index} accessibilityLabel={t("{page}쪽", { page: index + 1 })} accessibilityRole="button"
            accessibilityState={{ selected: page === index + 1 }} onPress={() => onSelect(index + 1)}
            style={[styles.button, { width: buttonWidth, paddingHorizontal: 4 }, page === index + 1 && styles.active]}>
            <Text style={[styles.buttonLabel, page === index + 1 && styles.light]}>{index + 1}</Text>
          </FeedbackButton>
        ))}
      </ScrollView>
      <Action label={t("다음")} disabled={page === total} onPress={() => onSelect(page + 1)} />
    </View>
  );
}

function DiscoveryMovie({ item, list, poster }: { item: DiscoveryListItem; list: DiscoveryList; poster: boolean }) {
  const styles = useSocialStyles();
  const { t } = useI18n();
  const { onMovie } = useAccount();
  const { archive, origin, ready, saving, toggleWatchlist } = useArchive();
  const [expanded, setExpanded] = useState(false);
  const watchlisted = archive.watchlist.includes(item.movie.id);
  const competitionLabel = list.award?.competitionLabel;
  const detail = [
    poster && item.movie.year && t("{year}년 개봉", { year: item.movie.year }),
    item.awardYear && t("{year}년 수상", { year: item.awardYear }),
    item.watched && t("관람"),
    item.rating !== null && "★ " + item.rating.toFixed(1),
  ].filter(Boolean).join(" · ");
  return (
    <View style={[styles.card, poster && { flex: 1, maxWidth: "49%", padding: 10 }]}>
      {poster ? (
        <FeedbackButton style={styles.stack} accessibilityRole="button" onPress={() => onMovie(item.movie.id)}>
          <Poster movie={item.movie} origin={origin} style={{ width: "100%" }} />
          <Text style={styles.label}>{item.movie.title}</Text>
          {!!detail && <Text style={styles.caption}>{detail}</Text>}
        </FeedbackButton>
      ) : <MovieRow movie={item.movie} onPress={onMovie} detail={detail} />}
      {!!item.note && <Text style={styles.note}>{item.note}</Text>}
      <View style={styles.wrap}>
        {!item.watched && (
          <Action
            label={watchlisted ? t("찜 해제") : t("찜하기")}
            disabled={!ready || saving}
            selected={watchlisted}
            onPress={() => void toggleWatchlist(item.movie)}
          />
        )}
        {competitionLabel && item.competitionKey && (
          <Action
            label={expanded ? t("{category} 닫기", { category: t(competitionLabel) }) : t("{category} 보기", { category: t(competitionLabel) })}
            onPress={() => setExpanded(!expanded)}
          />
        )}
      </View>
      {expanded && item.competitionKey && (
        <Resource<AwardCompetition> path={competitionPath(list.id, item.competitionKey)} memberTokenOnly>
          {competition => competition.items.flatMap(entry => [entry, entry.secondPart]).map((movie, index) => {
            if (!movie) return null;
            const title = movie.title + (movie.won ? " · " + t("수상") : "");
            const movieId = movie.movieId;
            if (!movieId) return <Text key={index} style={styles.caption}>{title}</Text>;
            return <Action key={index} label={title} onPress={() => onMovie(movieId)} />;
          })}
        </Resource>
      )}
    </View>
  );
}
