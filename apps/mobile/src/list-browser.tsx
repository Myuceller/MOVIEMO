import { useI18n } from "@moviemo/i18n/client";
import { useState, type ReactNode } from "react";
import { Image, ScrollView, SectionList, View } from "react-native";
import { Text, TextInput } from "./typography";
import { FeedbackButton } from "./press-feedback";
import type { DiscoveryList, DiscoveryOverview } from "@moviemo/types";
import { useAppearance } from "./appearance";
import { useArchive } from "./archive";
import { useAuth } from "./auth";
import {
  directoryGroups, discoveryListTitle, discoveryPath, getListProgress, listSectionNeedsAccount,
  type BrowserSection, type DirectoryEntry,
} from "./list-discovery-model";
import { getHttpsUrl } from "./movie-detail/watch-providers";
import { Resource, useAccount } from "./social/requests";
import { Action, Choices, IconButton, useSocialStyles } from "./social/ui";

interface BrowserProps {
  browseLists?: boolean;
  onOpen: (id: string) => void;
  children: ReactNode;
}

export function ListBrowser({ browseLists, onOpen, children }: BrowserProps) {
  const styles = useSocialStyles();
  const { colors } = useAppearance();
  const { t } = useI18n();
  const viewer = useAccount();
  const { openLogin } = useAuth();
  const { saving } = useArchive();
  const [section, setSection] = useState<BrowserSection>(browseLists ? "all" : "mine");
  const [search, setSearch] = useState("");
  const sections: Record<BrowserSection, string> = {
    mine: t("내 리스트"), all: t("둘러보기"), award: t("수상작"), director: t("감독"),
    members: t("회원"), saved: t("저장됨"), recommended: t("추천"),
  };
  function renderSection() {
    if (listSectionNeedsAccount(viewer, section)) {
      const notice = viewer.userId
        ? t("계정을 연결하면 리스트를 만들고 친구와 공유할 수 있어요. 관람 기록과 찜은 지금도 남길 수 있어요.")
        : t("계정을 연결하면 리스트를 만들고 저장하거나 내 취향에 맞는 추천을 받을 수 있어요.");
      return (
        <View style={styles.center}>
          <Text style={styles.note}>{notice}</Text>
          <Action primary label={t("계정 연결하기")} disabled={saving} onPress={openLogin} />
        </View>
      );
    }
    if (section === "mine") return children;
    return (
      <>
        <View style={[styles.row, styles.search, { marginHorizontal: 18, marginTop: 12 }]}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            accessibilityLabel={t("리스트 검색")}
            placeholder={t("감독명, 리스트 제목, 시상 부문")}
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            style={[styles.grow, styles.searchInput]}
          />
          {search.length > 0 && <IconButton icon="close" label={t("리스트 검색어 지우기")} onPress={() => setSearch("")} />}
        </View>
        <Resource<DiscoveryOverview> path={discoveryPath} refreshWhileVisible revalidateAccess>
          {overview => (
            <SectionList<DirectoryEntry, { title: string; data: DirectoryEntry[] }>
              key={section + "-" + search}
              contentContainerStyle={styles.content}
              sections={directoryGroups(overview, section, search, t)}
              keyExtractor={entry => entry.kind + "-" + entry.id}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              stickySectionHeadersEnabled={false}
              renderSectionHeader={({ section: group }) => (
                <Text style={styles.title} accessibilityRole="header">{group.title} · {group.data.length}</Text>
              )}
              ListEmptyComponent={
                <Text style={styles.note}>{search.trim() ? t("일치하는 리스트가 없어요.") : t("아직 표시할 리스트가 없어요.")}</Text>
              }
              ListFooterComponent={overview.membersUnavailable && (section === "members" || section === "all")
                ? <Text style={styles.note}>{t("회원 리스트를 불러오지 못했어요. 잠시 후 다시 확인해 주세요.")}</Text> : undefined}
              renderItem={({ item }) => item.kind === "category"
                ? <Action label={item.title + " · " + t("{count}편", { count: item.itemCount })} onPress={() => onOpen(item.id)} />
                : <ListCard list={item} onOpen={onOpen} recommended={section === "recommended"} />}
            />
          )}
        </Resource>
      </>
    );
  }

  return (
    <View style={styles.page}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 10 }}>
        <Choices labels={sections} selected={section} onSelect={setSection} />
      </ScrollView>
      {renderSection()}
    </View>
  );
}

function ListCard({ list, onOpen, recommended }: {
  list: DiscoveryList;
  onOpen: (id: string) => void;
  recommended: boolean;
}) {
  const styles = useSocialStyles();
  const { t } = useI18n();
  const viewer = useAccount();
  const progress = getListProgress(viewer, list);
  return (
    <FeedbackButton accessibilityRole="button" style={styles.card} onPress={() => onOpen(list.id)}>
      <Text style={styles.title}>{discoveryListTitle(list, t)}</Text>
      <Text style={styles.caption}>
        {list.kind === "member" ? list.ownerName : t(list.ownerName)} · {t("{count}편", { count: list.itemCount })}
        {progress && " · " + t("{count}편 관람 ({percent}%)", {
          count: progress.watchedCount,
          percent: progress.percentage,
        })}
        {list.saved && " · " + t("저장됨")}
      </Text>
      <ListPosters posters={list.posters} />
      {recommended && <Text style={styles.note}>{t("내가 4점 이상 준 영화가 {count}편 있어요.", { count: list.likedCount })}</Text>}
      {!!list.description && <Text numberOfLines={2} style={styles.note}>{list.kind === "member" ? list.description : t(list.description)}</Text>}
    </FeedbackButton>
  );
}

export function ListPosters({ posters }: Pick<DiscoveryList, "posters">) {
  const styles = useSocialStyles();
  if (!posters.length) return null;
  return (
    <View style={styles.wrap}>
      {posters.map((poster, index) => {
        const uri = getHttpsUrl(poster.poster);
        return uri && <Image key={poster.id + "-" + index} source={{ uri }} style={styles.poster} />;
      })}
    </View>
  );
}
