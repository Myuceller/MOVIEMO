"use client";

import { getListTitle } from "@/lib/list-title";
import { defineMessage, type Translator } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import dynamic from "next/dynamic";
import { ArrowRight, Bookmark, ChevronLeft, LibraryBig, Search, X } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { fetchDiscoveryOverview, fetchListPreview, type ListDirectorySnapshot } from "@/lib/api/list-discovery";
import { selectPreviewLists } from "@/lib/list-preview";
import { curatedListPath, listDetailHref } from "@/lib/list-navigation";
import { followListLink } from "./workspace-navigation";
import type { DiscoveryList } from "@/types/list-discovery";
import { DiscoveryPlaceholder, PreviewPlaceholder } from "./list-discovery-loading";
import { ListPages } from "./list-pages";
import {
  AwardName, ListLayoutToggle, ListPosterThumbnail, ListProgress, LoadError, useListResource,
  type AccountProps, type BrowserProps, type ListLayoutProps,
} from "./list-discovery-shared";
import styles from "./list-discovery.module.css";

const DeferredListDetail = dynamic(() => import("./list-discovery-detail").then(module => module.ListDetail), {
  loading: DiscoveryPlaceholder,
});

const COMPACT_POSTER_COUNT = 3;

interface ListCardProps {
  list: DiscoveryList;
  isSignedIn: boolean;
  saved: boolean;
  personalized: boolean;
  compact?: boolean;
}

const ListCard = memo(function ListCard({ list, isSignedIn, saved, personalized, compact = false }: ListCardProps) {
  const { t } = useI18n();
  const destination = listDetailHref(list, saved);
  const group = list.kind === "award" ? t("영화상") : t("감독");
  const displayTitle = getListTitle(list, t);
  const title = compact && list.kind === "director" ? displayTitle.replace(/의 영화들$/, "") : displayTitle;
  const award = !saved && !personalized ? list.award : undefined;
  const covers = compact ? list.posters.slice(0, COMPACT_POSTER_COUNT) : list.posters;
  return (
    <article className={styles.card} data-compact={compact || undefined}>
      <a href={destination} className={styles.cardLink} onClick={followListLink}>
        <div className={styles.covers} aria-hidden="true">
          {covers.map(poster => compact
            ? <ListPosterThumbnail key={poster.id} poster={poster.poster} />
            : <Image key={poster.id} src={poster.poster} alt="" width={96} height={144} loading="lazy" />
          )}
        </div>
        <div className={styles.caption}>
          {!award && (!compact || list.kind === "member") && (
            <small>{list.kind === "member" ? list.ownerName : t("무비모 · ") + group}</small>
          )}
          <h3>{award ? <AwardName name={award.name} /> : title}</h3>
          {award && (
            <span className={styles.categorySummary}>
              {t(award.categories[0].label)} <span>{t("외 {count}개 부문", { count: award.categories.length - 1 })}</span>
            </span>
          )}
        </div>
        {personalized && <p>{t("내가 4점 이상 준 영화가 {count}편 있어요.", { count: list.likedCount })}</p>}
        <ListProgress watched={isSignedIn ? list.watchedCount : null} total={list.itemCount} />
      </a>
    </article>
  );
});

const GUEST_DIRECTORY_REUSE_MS = 30_000;

interface DirectoryAccess {
  directoryRef: RefObject<ListDirectorySnapshot | null>;
}

type PreviewProps = DirectoryAccess & Pick<BrowserProps, "userId" | "watchedRatings">;
type ListBrowserProps = BrowserProps & DirectoryAccess & {
  Detail?: typeof DeferredListDetail;
};

// 미리보기와 전체 목록이 같은 지연 로더를 사용해 첫 전체보기에도 받은 모듈을 바로 쓴다.
export function ListDiscovery(props: PreviewProps | ListBrowserProps) {
  if ("listId" in props) return <ListBrowser {...props} />;
  return <ListPreview {...props} />;
}

// 비회원이 무비모 선정작만 본 직후에 한해 재사용한다. 회원 게시물이 있으면 공개 범위를 재확인한다.
function recentGuestDirectory(snapshot: ListDirectorySnapshot | null, userId: string | null) {
  if (userId || !snapshot || snapshot.userId || snapshot.overview.membersUnavailable) return null;
  if (snapshot.overview.members.length || Date.now() - snapshot.checkedAt >= GUEST_DIRECTORY_REUSE_MS) return null;
  return snapshot.overview;
}

function ListPreview({
  userId, watchedRatings, directoryRef,
}: PreviewProps) {
  const { t } = useI18n();
  const section = useRef<HTMLElement>(null);
  const [approaching, setApproaching] = useState(false);
  const load = useCallback(async (signal: AbortSignal, { refresh }: { refresh: boolean }) => {
    const recent = recentGuestDirectory(directoryRef.current, userId);
    if (recent && !refresh) return { lists: selectPreviewLists(recent) };
    if (recent) directoryRef.current = null;
    return fetchListPreview(userId, signal);
  }, [directoryRef, userId]);
  const { result, error, refresh } = useListResource(load, approaching, watchedRatings);

  useEffect(() => {
    const target = section.current;
    if (!target) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setApproaching(true);
      observer.disconnect();
    }, { rootMargin: "160px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={section} className={styles.preview} data-list-preview aria-label={t("영화 리스트 미리보기")}>
      <div className={styles.heading}>
        <h2>{t("영화 리스트 둘러보기")}</h2>
        <a href="#lists" aria-label={t("영화 리스트 전체보기")}>{t("전체보기")} <ArrowRight size={17} /></a>
      </div>
      {error ? <LoadError message={error} retry={refresh} /> : !result ? <PreviewPlaceholder /> : (
        <div className={styles.grid}>
          {result.lists.map(list => (
            <ListCard key={list.id} list={list} isSignedIn={!!userId} saved={false} personalized={false} />
          ))}
        </div>
      )}
    </section>
  );
}

function normalizeListSearch(value: string) {
  // 영문 이름의 악센트를 지운 뒤 한글 자모는 다시 합친다.
  const withoutAccents = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
  return withoutAccents.toLowerCase().replace(/[\s-]+/g, "");
}

function matchesListSearch(list: DiscoveryList, query: string, t: Translator) {
  if (normalizeListSearch(getListTitle(list, t)).includes(query)) return true;
  if (list.award && normalizeListSearch(t(list.award.name)).includes(query)) return true;
  if (normalizeListSearch(list.title).includes(query)) return true;
  if (list.award && normalizeListSearch(list.award.name).includes(query)) return true;
  return list.kind !== "member" && normalizeListSearch(list.id).includes(query);
}

function findAwardCategories(lists: DiscoveryList[], query: string, t: Translator) {
  if (!query) return [];
  return lists.flatMap(list => {
    const award = list.award;
    if (!award || matchesListSearch(list, query, t)) return [];
    return award.categories.flatMap(category => {
      const title = t(award.name) + " " + t(category.label);
      const originalTitle = award.name + " " + category.label;
      if (!normalizeListSearch(title).includes(query) && !normalizeListSearch(originalTitle).includes(query)) {
        return [];
      }
      return [{ ...category, title }];
    });
  });
}

interface DirectoryProps extends AccountProps, ListLayoutProps, DirectoryAccess {
  saved: boolean;
  search: string;
  onSearch: (value: string) => void;
  pages: Record<string, number>;
  onPageChange: (section: string, page: number) => void;
}

function ListDirectory({
  userId, saved, onLogin, search, onSearch, showPosters, onShowPosters, pages, onPageChange, directoryRef,
}: DirectoryProps) {
  const { t } = useI18n();
  const searchField = useRef<HTMLInputElement>(null);
  const load = useCallback(async (signal: AbortSignal, { refresh }: { refresh: boolean }) => {
    const recent = recentGuestDirectory(directoryRef.current, userId);
    if (recent && !refresh) return recent;
    const snapshot = await fetchDiscoveryOverview(userId, signal, directoryRef.current);
    if (!signal.aborted) directoryRef.current = snapshot;
    return snapshot.overview;
  }, [directoryRef, userId]);
  const { result, error, refresh } = useListResource(load, !saved || !!userId);
  if (saved && !userId) return <p className={styles.empty}><button onClick={() => onLogin({ kind: "saved-lists" })}>{t("로그인하고 저장한 리스트 보기")}</button></p>;
  if (error) return <LoadError message={error} retry={refresh} />;
  if (!result) return <DiscoveryPlaceholder />;

  function group(titleKey: string, lists: DiscoveryList[], personalized = false) {
    if (lists.length === 0) return null;
    const title = t(titleKey);
    return (
      <section className={styles.group}>
        <h2>{title} <span>{lists.length}</span></h2>
        <ListPages items={lists} label={title} unit="개" page={pages[titleKey] ?? 1}
          onPageChange={page => onPageChange(titleKey, page)}>
          {pageItems => (
            <div className={styles.grid} data-compact={!showPosters || undefined}
              data-awards={lists.every(list => list.kind === "award") || undefined}>
              {pageItems.map(list => (
                <ListCard key={list.id} list={list} isSignedIn={!!userId} saved={saved}
                  personalized={personalized} compact={!showPosters} />
              ))}
            </div>
          )}
        </ListPages>
      </section>
    );
  }
  if (saved) {
    return result.saved.length ? (
      <>
        <ListLayoutToggle showPosters={showPosters} onShowPosters={onShowPosters} />
        {group(defineMessage("저장한 리스트"), result.saved)}
      </>
    ) : (
      <div className={styles.empty}>
        <LibraryBig size={28} />
        <h2>{t("아직 저장한 리스트가 없어요.")}</h2>
        <a href="#lists">{t("영화 리스트 둘러보기")} <ArrowRight size={16} /></a>
      </div>
    );
  }
  const query = normalizeListSearch(search);
  const matchingCategories = findAwardCategories(result.curated, query, t);
  const curated = query ? result.curated.filter(list => matchesListSearch(list, query, t)) : result.curated;
  const awards = curated.filter(list => list.kind === "award");
  const members = query ? result.members.filter(list => matchesListSearch(list, query, t)) : result.members;

  function clearSearch() {
    onSearch("");
    searchField.current?.focus();
  }

  return (
    <>
      <div className={styles.heading}>
        <h1>{t("영화 리스트")} <em>{t("둘러보기")}</em></h1>
        {userId && <a href="#saved-lists"><Bookmark size={16} /> {t("저장한 리스트")}</a>}
      </div>
      <div className={styles.directoryControls}>
        <div className={styles.search}>
          <Search size={18} aria-hidden="true" />
          <input
            ref={searchField}
            type="search"
            aria-label={t("감독 이름이나 리스트 제목, 시상 부문 검색")}
            placeholder={t("감독명, 리스트 제목, 시상 부문")}
            value={search}
            onChange={event => onSearch(event.target.value)}
          />
          {search && <button type="button" aria-label={t("리스트 검색어 지우기")} onClick={clearSearch}><X size={18} /></button>}
        </div>
        <ListLayoutToggle showPosters={showPosters} onShowPosters={onShowPosters} />
      </div>
      {!userId && <button className={styles.guestNotice} onClick={() => onLogin({ kind: "progress" })}>{t("로그인하고 본 영화 수와 관람률 확인하기")} <ArrowRight size={16} /></button>}
      {!query && group(defineMessage("내가 좋아한 영화가 담긴 리스트"), result.recommended, true)}
      {matchingCategories.length > 0 && (
        <section className={styles.group}>
          <h2>{t("시상 부문")} <span>{matchingCategories.length}</span></h2>
          <div className={styles.categoryResults}>
            {matchingCategories.map(category => (
              <a key={category.id} href={curatedListPath("award", category.id)} onClick={followListLink}>
                {category.title}
                <span>{t("{count}편", { count: category.itemCount })}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
      )}
      {group(defineMessage("영화 시상식"), awards.filter(list => list.award?.competitionLabel === "후보작"))}
      {group(defineMessage("영화제"), awards.filter(list => list.award?.competitionLabel === "경쟁작"))}
      {group(defineMessage("감독별 장편 영화"), curated.filter(list => list.kind === "director"))}
      {group(defineMessage("누군가의 영화 리스트"), members)}
      {query && !curated.length && !members.length && !matchingCategories.length && (
        <p role="status" className={styles.empty}>{t("일치하는 리스트가 없어요.")} <button onClick={clearSearch}>{t("전체 보기")}</button></p>
      )}
      {!query && !result.membersUnavailable && !result.members.length && userId && (
        <section className={styles.group}>
          <h2>{t("누군가의 영화 리스트")}</h2>
          <div className={styles.empty}>
            <p>{t("내가 좋아하는 영화들을 모아 첫 리스트를 소개해 보세요.")}</p>
            <a href="/app?collection=lists#collection">{t("내가 만든 리스트 보기")} <ArrowRight size={16} /></a>
          </div>
        </section>
      )}
      {result.membersUnavailable && <LoadError message={t("회원 리스트를 불러오지 못했어요.")} retry={refresh} />}
    </>
  );
}

function ListBrowser({ Detail = DeferredListDetail, ...props }: ListBrowserProps) {
  const { t } = useI18n();
  const { saved, listId } = props;
  const [search, setSearch] = useState("");
  const [pages, setPages] = useState<Record<string, number>>({});
  const [showPosters, setShowPosters] = useState(false);
  const layout = { showPosters, onShowPosters: setShowPosters };
  const directoryHref = saved ? "#saved-lists" : "/app#lists";

  function changeSearch(value: string) {
    setSearch(value);
    setPages({});
  }

  function changePage(section: string, page: number) {
    setPages(previous => ({ ...previous, [section]: page }));
  }

  return (
    <section data-list-browser className={saved && !listId ? styles.savedBrowser : styles.browser}>
      {(!saved || listId) && (
        <a className={styles.back} href={listId ? directoryHref : "#discover"} onClick={followListLink}>
          <ChevronLeft size={17} /> {listId ? (saved ? t("저장한 리스트") : t("리스트 둘러보기")) : t("발견")}
        </a>
      )}
      {listId
        ? <Detail {...props} {...layout} listId={listId} />
        : <ListDirectory {...props} {...layout} search={search} onSearch={changeSearch} pages={pages} onPageChange={changePage} />}
    </section>
  );
}
