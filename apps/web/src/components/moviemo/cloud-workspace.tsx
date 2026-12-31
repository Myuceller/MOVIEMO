"use client";

import { defineMessage } from "@moviemo/i18n";
import { getRegionName } from "@moviemo/i18n/region";
import { useI18n } from "@moviemo/i18n/client";
import { formatMonth } from "./date-labels";
import Image from "next/image";
import { trackFeature } from "@/lib/analytics/events";
import { formatKoreanInteger } from "@/lib/korean-format";
import dynamic from "next/dynamic";
import { movies as sampleCatalog } from "@/data/movies";

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Bookmark, Check, Plus, Search } from "lucide-react";
import type { TasteCardFilmTitle } from "@/lib/taste-card-details";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import type { Movie as CatalogMovie } from "@/types/movie";
import { getLatestLogsByMovie, newId, getTodayInSeoul, type FilmLog, type SceneState } from "@/lib/scene-store";
import { buildCollectionViewUrl, readCollectionViewFromUrl } from "@/lib/collection-navigation";
import { parseGroupLocation } from "@/lib/group-navigation";
import { curatedListPath, readListLocation } from "@/lib/list-navigation";
import { siteUrl } from "@/lib/site-url";
import type { ListDirectorySnapshot } from "@/lib/api/list-discovery";
import { DiscoveryPlaceholder, PreviewPlaceholder } from "./list-discovery-loading";
import listStyles from "./list-discovery-frame.module.css";
import type { RecordFilter } from "@/lib/collection-insights";
import { buildDiaryMonthUrl, readDiaryMonthFromUrl } from "@/lib/diary-navigation";
import {
  workspaceViews as views, readView, navigateWorkspace as navigate, replaceWorkspaceUrl, subscribeWorkspaceUrl, type View,
} from "./workspace-navigation";
import { RecordHint, useRecordGuide } from "./record-guide";
import { clearMovieLinkFromWorkspace, Empty, Modal } from "./ui";
import { normalizeMovie, mergeMovieCatalog } from "@/lib/archive-movies";
import { hasFinalConsonant } from "@/lib/korean";
import { WATCHED_MOVIES_PER_PAGE, type DiscoveryOverview } from "@/types/discovery";
import { useWatchedMoviesPage } from "@/hooks/use-watched-movies-page";
import { useMovieSearch } from "@/hooks/use-movie-search";
import { fetchMovieDetail } from "@/lib/api/movies";
import { sortLogs } from "@/lib/tier-view";
import { CollectionFrame, collectionTabs } from "./collection-frame";
import { DiaryPage } from "./diary-page";
import { FilmListsSkeleton, PrintRoomSkeleton, TierListsSkeleton, VhsArchiveSkeleton } from "./archive-skeletons";
import { FirstRecordPrompt, RecommendationPageSkeleton } from "./recommendation-layout";
import { RecordDialog, type OpeningRecord } from "./record-dialog";
import { DiscoveryHeroSkeleton, FriendsWorkspaceSkeleton, PendingMain, PublicCommunitySkeleton } from "./workspace-skeleton";
import { ArchivePlaceholder } from "./archive-placeholder";
import type { WorkspaceMember } from "./workspace-member";
import {
  loadCollectionViews, loadFriendsTab, loadGuestTasteHero, loadListDiscovery,
  loadPrintRoom, loadPublicCommunity, loadTasteHero, type EntryTab,
} from "./workspace-tab-modules";
import { useLoginAction } from "@/hooks/use-login-action";
import { createLoginRequest, type LoginAction, type LoginRequest } from "@/lib/login-action";
import { WorkspaceLogin } from "./workspace-login";
import guestStyles from "./guest-actions.module.css";
import { GuestLoginLink } from "./guest-login-link";
import { GuestNotice, WorkspaceHeader, WorkspaceFooter } from "./workspace-shell";
import { FilmCalendar, DayRecords } from "./film-calendar";
import { buildMonthSummary } from "@/lib/month-summary";
import { CatalogMode, CatalogFeedback, CatalogPagination, type LibraryMode } from "./catalog-controls";
import { DiscoveryPageFrame } from "./discovery-page-frame";
import styles from "./moviemo.module.css";
import { SlidingGroup } from "@/components/ui/sliding-group";
import { LoadingIndicator } from "@/components/ui/loading-indicator";

// 탭별 로딩 화면과 본문이 같은 달력과 목록 레이아웃을 공유한다.
export { ArchivePlaceholder, DiscoveryPlaceholder };

const DeferredPublicCommunity = dynamic(() => loadPublicCommunity().then(module => module.PublicCommunity), {
  loading: () => <PublicCommunitySkeleton groupHash="#friends/groups" />,
});
const DeferredGuestTasteHero = dynamic(() => loadGuestTasteHero().then(module => module.GuestTasteHero), {
  loading: DiscoveryHeroSkeleton,
});
const DeferredTasteHero = dynamic(() => loadTasteHero().then(module => module.TasteHero), {
  loading: DiscoveryHeroSkeleton,
});
const RecommendationPage = dynamic(() => import("./recommendation-page").then(module => module.RecommendationPage), {
  loading: RecommendationPageSkeleton,
});
const DeferredFriendsTab = dynamic(() => loadFriendsTab().then(module => module.FriendsTab), {
  loading: FriendsWorkspaceSkeleton,
});
const DeferredPrintRoom = dynamic(() => loadPrintRoom().then(module => module.PrintRoom), { loading: PrintRoomSkeleton });
const FilmLists = dynamic(() => import("./film-lists").then(module => module.FilmLists), { loading: () => <FilmListsSkeleton /> });
const DeferredListDiscovery = lazy(() => loadListDiscovery().then(module => ({ default: module.ListDiscovery })));
const DeferredVhsArchive = dynamic(() => loadCollectionViews().then(module => module.VhsArchive), { loading: VhsArchiveSkeleton });
const TopicTierLists = dynamic(() => import("./topic-tier-lists").then(module => module.TopicTierLists), { loading: () => <TierListsSkeleton /> });
const MonthImageDialog = dynamic(() => import("./month-image-dialog").then(module => module.MonthImageDialog));
const FilmJournals = dynamic(() => import("./film-journal").then(module => module.FilmJournals), { loading: () => <LoadingIndicator /> });

const sampleMovies = sampleCatalog.map(normalizeMovie);
const WATCHLIST_MOVIES_PER_PAGE = 20;
const discoveryFilters = [
  { id: "all", label: defineMessage("전체 영화") },
  { id: "watched", label: defineMessage("내가 본 영화") },
  { id: "watchlist", label: defineMessage("보고 싶은 영화") },
] as const;
type DiscoveryFilter = (typeof discoveryFilters)[number]["id"];

interface SelectedRecord {
  movie: Movie;
  entry?: FilmLog;
  date?: string;
  // 이 영화의 회차는 편집창에서만 사용한다. 빈 배열은 미관람이 확인된 경우다.
  movieLogs?: FilmLog[];
  historyRevision?: number;
}

type WorkspaceStore = {
  state: SceneState | null;
  overview?: DiscoveryOverview;
  loadDiscoveryOverview?: () => void;
  loadFullArchive?: () => Promise<SceneState | null>;
  loadMovieHistory?: (movieId: string, signal: AbortSignal) => Promise<
    (Pick<SceneState, "catalog" | "logs"> & { revision?: number }) | null
  >;
  loadRemainingTopFilms?: (revision: number, signal: AbortSignal) => Promise<TasteCardFilmTitle[]>;
  update: (fn: (state: SceneState) => SceneState) => Promise<boolean>;
  saveRecord: (movie: Movie, log: FilmLog, historyRevision?: number) => Promise<boolean>;
  deleteRecord?: (entry: FilmLog, historyRevision?: number) => Promise<boolean>;
  saveWatchlist: (movie: Movie, saved: boolean) => Promise<boolean>;
  storageError?: boolean;
  saving?: boolean;
  error?: string | null;
  refreshAfterConflict?: () => Promise<SceneState | null>;
  reload?: () => void;
};

const guestState: SceneState = { version: 1, userId: "", logs: [], catalog: [], watchlist: [], friends: [], recommendations: [], groups: [], comments: [] };
const guestStore: WorkspaceStore = { state: guestState, update: async () => false, saveRecord: async () => false, saveWatchlist: async () => false };
const guestSummary = { incomingRequests: 0, incomingGroupInvitations: 0, isSummaryPending: false };

// Loading and ready share a dialog. Starting a rewatch opens a fresh form at the top.
function recordDialogKey(movieId: string, hasEntry: boolean) {
  return `${movieId}-${hasEntry ? "saved" : "new"}`;
}

export function Workspace({ member, entryTab }: { member?: WorkspaceMember; entryTab: EntryTab }) {
  const { locale, region, t } = useI18n();
  const user = member?.user ?? null;
  const store: WorkspaceStore = member?.store ?? guestStore;
  const {
    PublicCommunity = DeferredPublicCommunity,
    GuestTasteHero = DeferredGuestTasteHero,
    TasteHero = DeferredTasteHero,
    FriendsTab = DeferredFriendsTab,
    PrintRoom = DeferredPrintRoom,
    VhsArchive = DeferredVhsArchive,
    ListDiscovery = DeferredListDiscovery,
  } = entryTab;
  const { state: fullState, overview, loadDiscoveryOverview, loadFullArchive, loadRemainingTopFilms, update, saveRecord, saveWatchlist, storageError, saving = false, error, reload } = store;
  const profile = member?.account.profile;
  const profileLoading = member?.account.loading ?? false;
  const socialSummary = member?.socialSummary ?? guestSummary;
  const accountName = profile?.displayName || user?.user_metadata?.full_name || t("나의 계정");
  // 탭, 리스트, 관람 월을 같은 브라우저 기록에서 읽어 중간 화면을 그리지 않는다.
  const initialList = entryTab.initialList;
  const initialHref = initialList && initialList.kind !== "member"
    ? curatedListPath(initialList.kind, initialList.id)
    : "";
  const href = useSyncExternalStore(
    subscribeWorkspaceUrl,
    () => location.pathname + location.search + location.hash,
    () => initialHref,
  );
  const workspaceUrl = useMemo(() => href ? new URL(href, siteUrl) : null, [href]);
  const locationHash = workspaceUrl?.hash ?? "";
  const view = readView(locationHash);
  const listLocation = readListLocation(locationHash, workspaceUrl?.pathname);
  const listDirectory = useRef<ListDirectorySnapshot | null>(null);
  const isOnDiscoveryHome = view === "discover" && !listLocation;
  // 목록과 상세를 오갈 때만 위로 이동한다. 같은 시상식의 부문 전환은 위치를 유지한다.
  const isListDetail = !!listLocation?.listId;
  const isListBrowser = !!listLocation;
  useLayoutEffect(() => {
    if (isListBrowser) window.scrollTo({ top: 0, behavior: "instant" });
  }, [isListBrowser, isListDetail, view]);
  const [recordFilter, setRecordFilter] = useState<RecordFilter>("all");
  // Moving to a menu further right slides the page in from the right, and the other way round. Derived while rendering, so no ref is read.
  const [pane, setPane] = useState<{ view: View; dir?: "forward" | "back" }>({ view });
  if (pane.view !== view) {
    if (pane.view === "collection") setRecordFilter("all");
    const order = [...views.map(item => item.id), "print"] as View[];
    setPane({ view, dir: order.indexOf(view) > order.indexOf(pane.view) ? "forward" : "back" });
  }
  const [loginPrompt, setLoginPrompt] = useState<(LoginRequest & { fromRecordLink?: boolean }) | null>(null);
  const [confirmBackup, setConfirmBackup] = useState(false);
  function requestLogin(action: LoginAction) {
    if (user) return;
    const url = new URL(location.href);
    if (selectedRecord) {
      url.searchParams.set("movie", selectedRecord.movie.id);
      history.replaceState(history.state, "", url);
    }
    setLoginPrompt(createLoginRequest(action, url));
  }
  const [filter, setFilter] = useState<DiscoveryFilter>("all");
  const [watchedPage, setWatchedPage] = useState(1);
  const [watchlistPage, setWatchlistPage] = useState(1);
  const [retainedWatchlistMovies, setRetainedWatchlistMovies] = useState<Movie[] | null>(null);
  const [bookmarkPending, setBookmarkPending] = useState(false);
  const watchlistSelected = isOnDiscoveryHome && filter === "watchlist";
  const isViewingWatchlist = watchlistSelected && !!fullState;
  const needsWatchlistMovies = watchlistSelected && !!overview && overview.watchlistIds.length > 0;
  if (!isViewingWatchlist && retainedWatchlistMovies) setRetainedWatchlistMovies(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<SelectedRecord | null>(null);
  const [picker, setPicker] = useState(false);
  const searchField = useRef<HTMLLabelElement>(null);
  const [pickerDate, setPickerDate] = useState<string | undefined>();
  const currentMonth = getTodayInSeoul().slice(0, 7);
  const month = workspaceUrl ? readDiaryMonthFromUrl(workspaceUrl, currentMonth) : currentMonth;
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [isMonthImageDialogOpen, setIsMonthImageDialogOpen] = useState(false);
  const collectionView = workspaceUrl ? readCollectionViewFromUrl(workspaceUrl, collectionTabs.map(tab => tab.id)) : "vhs";
  const guestTierLoginHandler = useRef<((sameTab: boolean) => string | null) | null>(null);
  const registerGuestTierLoginHandler = useCallback((handler: ((sameTab: boolean) => string | null) | null) => {
    guestTierLoginHandler.current = handler;
  }, []);
  const prepareGuestTierLogin = useCallback((sameTab: boolean) => guestTierLoginHandler.current?.(sameTab), []);
  const [libraryMode, setLibraryMode] = useState<LibraryMode>("tmdb");
  const isLiveCatalog = filter === "all" && libraryMode === "tmdb";
  const catalog = useMovieSearch({
    enabled: isOnDiscoveryHome && isLiveCatalog,
    includePopular: true,
    scope: "korea",
  });
  const { searchInput: query, debouncedSearchQuery: apiQuery, page, setPage } = catalog;
  const pickerCatalog = useMovieSearch({
    enabled: libraryMode === "tmdb" && picker,
    includePopular: true,
  });
  const { searchInput: pickerQuery, page: pickerPage, setPage: setPickerPage } = pickerCatalog;
  const discoverySectionRef = useRef<HTMLElement>(null);
  const catalogListRef = useRef<HTMLElement>(null);
  const catalogWasApproached = useRef(false);
  const scrollToCatalogOnPageChange = useRef(false);
  useLayoutEffect(() => {
    if (!scrollToCatalogOnPageChange.current) return;
    scrollToCatalogOnPageChange.current = false;
    // 짧은 페이지에서 돌아올 때도 새 스켈레톤이 차지하는 높이를 기준으로 이동한다.
    catalogListRef.current?.focus({ preventScroll: true });
    discoverySectionRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [page, watchedPage, watchlistPage, filter]);
  const [catalogPageLayout, setCatalogPageLayout] = useState<{
    query: string;
    slots: number;
    totalPages: number;
    totalResults: number;
  } | null>(null);
  const [openingRecord, setOpeningRecord] = useState<OpeningRecord | null>(null);
  const guide = useRecordGuide({
    enabled: !!user && isOnDiscoveryHome,
    picker,
    hasRecordDialog: !!(openingRecord || selectedRecord),
  });
  const detailRequest = useRef<AbortController | null>(null);
  const isGuest = !user;
  useEffect(() => {
    const url = new URL(location.href);
    const id = url.searchParams.get("movie");
    if (!id) return;
    const sample = sampleMovies.find(movie => movie.id === id);
    if (!sample && !/^[1-9]\d*$/.test(id)) return;
    const startRecording = url.searchParams.get("action") === "record";
    const controller = new AbortController();
    detailRequest.current = controller;
    const shouldRestoreLogin = isGuest && history.state?.moviemoLogin === true;
    if (startRecording || shouldRestoreLogin) {
      queueMicrotask(() => {
        if (controller.signal.aborted) return;
        const currentUrl = new URL(location.href);
        currentUrl.searchParams.delete("action");
        history.replaceState(history.state, "", currentUrl);
        if (isGuest) {
          const request = createLoginRequest({ kind: "record-movie" }, currentUrl);
          setLoginPrompt({ ...request, fromRecordLink: true });
        }
      });
    }
    const details = sample ? Promise.resolve(sample) : fetchMovieDetail(id, controller.signal).then(normalizeMovie);
    details.then(movie => {
      if (!controller.signal.aborted) setSelectedRecord({ movie });
    }).catch(() => { if (!controller.signal.aborted) setToast(t("영화 상세를 불러오지 못했어요. 다시 검색해 주세요.")); });
    return () => controller.abort();
  }, [isGuest, t]);
  const isRecordVisible = !!selectedRecord && (!user || !!fullState || selectedRecord.movieLogs !== undefined)
    && !loginPrompt?.fromRecordLink;
  const isDetailReady = isRecordVisible && (
    selectedRecord.movie.source !== "tmdb" || !!selectedRecord.movie.detailLoaded
  );
  useEffect(() => {
    if (isDetailReady) trackFeature("movie_detail_opened");
  }, [isDetailReady]);

  const lastTrackedQuery = useRef("");
  useEffect(() => {
    if (!apiQuery) lastTrackedQuery.current = "";
    if (view !== "discover" || filter !== "all" || page !== 1 || libraryMode !== "tmdb") return;
    if (catalog.result?.status !== "success" || query.trim() !== apiQuery) return;
    if (lastTrackedQuery.current === apiQuery) return;
    lastTrackedQuery.current = apiQuery;
    trackFeature("movie_search_completed");
  }, [apiQuery, catalog.result, filter, libraryMode, page, query, view]);

  useEffect(() => () => detailRequest.current?.abort(), []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  function notify(message: string) { setToast(message); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 4500); }
  function changeCollectionView(nextCollectionView: string, filter: RecordFilter = "all") {
    setRecordFilter(filter);
    const currentUrl = new URL(window.location.href);
    const nextUrl = buildCollectionViewUrl(currentUrl, nextCollectionView);
    if (listLocation?.saved) nextUrl.hash = "#collection";
    replaceWorkspaceUrl(nextUrl);
  }
  function openCollectionRecords(filter: RecordFilter) {
    changeCollectionView("vhs", filter);
    navigate("collection");
  }
  function changeDiaryMonth(selectedMonth: string) {
    const currentUrl = new URL(window.location.href);
    const nextUrl = buildDiaryMonthUrl(currentUrl, selectedMonth, getTodayInSeoul().slice(0, 7));
    replaceWorkspaceUrl(nextUrl);
  }
  function openDiaryMonth(selectedMonth: string) {
    changeDiaryMonth(selectedMonth);
    navigate("diary");
  }
  const liveMovies = useMemo(() => catalog.result?.status === "success" ? catalog.result.data.data.map(normalizeMovie) : [], [catalog.result]);
  const pickerMovies = useMemo(() => pickerCatalog.result?.status === "success" ? pickerCatalog.result.data.data.map(normalizeMovie) : [], [pickerCatalog.result]);
  useEffect(() => {
    if (needsWatchlistMovies) void loadFullArchive?.();
  }, [needsWatchlistMovies, loadFullArchive]);

  const browsingLists = listLocation && (listLocation.listId ? !!overview : !listLocation.saved);
  const canRenderWithoutFullArchive = view === "friends" || browsingLists || (isOnDiscoveryHome && !!overview);
  const accountShell = useMemo(() => user ? { ...guestState, userId: user.id } : null, [user]);
  const state = fullState ?? (canRenderWithoutFullArchive ? accountShell : null);

  const movies = useMemo(() => mergeMovieCatalog(sampleMovies, state?.catalog ?? [], liveMovies, pickerMovies), [state?.catalog, liveMovies, pickerMovies]);
  const accountId = state?.userId;
  const logs = state?.logs;
  const savedMovies = state?.watchlist;
  const myLogs = useMemo(() => getLatestLogsByMovie(logs ?? [], accountId ?? ""), [logs, accountId]);
  const latestLogByMovieId = useMemo(() => new Map(myLogs.map(log => [log.movieId, log])), [myLogs]);
  const isShowingLists = view === "collection" && (collectionView === "lists" || collectionView === "tier");
  const watchedMoviesForLists = useMemo(() => {
    if (!isShowingLists) return [];
    return movies.filter((movie) => latestLogByMovieId.has(movie.id));
  }, [isShowingLists, movies, latestLogByMovieId]);
  const watchedRatings = useMemo(() => new Map(overview?.watchedRatings ?? myLogs.map(log => [log.movieId, log.rating] as const)), [overview?.watchedRatings, myLogs]);
  const watchlistIds = useMemo(() => new Set(
    overview?.watchlistIds ?? savedMovies?.filter(saved => saved.userId === accountId).map(saved => saved.movieId),
  ), [overview, savedMovies, accountId]);
  const watchlistMovies = useMemo(() => {
    if (!isViewingWatchlist) return [];
    const saved = movies.filter(movie => watchlistIds.has(movie.id));
    // 마지막 북마크가 사라지면 서버가 영화도 정리하므로, 이번 방문에서는 카드와 순서를 함께 보관한다.
    return retainedWatchlistMovies ? mergeMovieCatalog(retainedWatchlistMovies, saved) : saved;
  }, [isViewingWatchlist, movies, watchlistIds, retainedWatchlistMovies]);

  const searchTerm = query.trim();
  const usesRemoteWatchedPage = !!overview && isOnDiscoveryHome && filter === "watched" && (watchedPage !== 1 || !!searchTerm);
  const watchedMovies = useWatchedMoviesPage({
    userId: user?.id, page: watchedPage, query: searchTerm, revision: overview?.revision,
    enabled: usesRemoteWatchedPage,
  });
  const watchedResult = watchedMovies.result;
  const isWatchedPageLoading = usesRemoteWatchedPage && !watchedResult && !watchedMovies.error;

  const films = useMemo(() => {
    if (view !== "discover") return [];
    if (overview && filter === "watched") {
      if (usesRemoteWatchedPage) return watchedResult?.movies ?? [];
      return overview.firstWatchedMovies;
    }
    if (filter === "all" && libraryMode === "tmdb") return liveMovies;
    const searchTerm = query.trim().toLowerCase();
    let candidates = movies;
    if (filter === "all") candidates = sampleMovies;
    if (filter === "watchlist") candidates = watchlistMovies;
    return candidates.filter(movie => {
      if (filter === "watched" && !latestLogByMovieId.has(movie.id)) return false;
      return !searchTerm || `${movie.title} ${movie.originalTitle} ${movie.director ?? ""}`.toLowerCase().includes(searchTerm);
    });
  }, [
    view, filter, libraryMode, liveMovies, movies, query, latestLogByMovieId, watchlistMovies, overview,
    usesRemoteWatchedPage, watchedResult,
  ]);

  const readyUserId = state?.userId;
  const showPersonalLogin = isGuest && filter !== "all";

  useLoginAction(readyUserId, "pick-movie", action => chooseFilm(action.date));
  useLoginAction(readyUserId, "backup", () => setConfirmBackup(true));
  useLoginAction(readyUserId, "filter", action => {
    catalog.restoreSearch(action.query, 1);
    setFilter(action.filter);
    scrollToCatalogOnPageChange.current = true;
  });
  useLoginAction(readyUserId, "bookmark", action => {
    if (action.query !== undefined) catalog.restoreSearch(action.query, action.page ?? 1);
    if (watchlistIds.has(action.movie.id)) {
      notify(t("이미 보고 싶은 영화에 담겨 있어요."));
      return;
    }
    void updateWatchlist(action.movie, true);
  });
  useEffect(() => {
    if (!readyUserId || workspaceUrl?.searchParams.get("compose") !== "1") return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const url = new URL(location.href);
      url.searchParams.delete("compose");
      replaceWorkspaceUrl(url);
      setPicker(true);
    });
    return () => { active = false; };
  }, [readyUserId, workspaceUrl]);

  const guestLoginLink = !user && (
    <GuestLoginLink
      listPath={listLocation && !locationHash ? workspaceUrl?.pathname : undefined}
      locationHash={locationHash}
      collectionView={collectionView}
      diaryMonth={month}
      onGuestLogin={prepareGuestTierLogin}
    />
  );

  if (!state) return <div className={styles.app}>
    <div className={styles.viewportFrame}>
      <WorkspaceHeader
        user={user}
        profile={profile}
        socialSummary={socialSummary}
        accountLoading={!error || profileLoading}
        view={view}
        navigate={navigate}
        onOpenCollectionRecords={openCollectionRecords}
        guestLoginLink={guestLoginLink}
      />
      {error
        ? <main id="main" className={styles.loading}><p role="alert">{error}</p><button className={styles.blackButton} onClick={reload}>{t("다시 불러오기")}</button></main>
        : <PendingMain>
            {listLocation && <DiscoveryPlaceholder />}
            {!listLocation && view === "discover" && <DiscoveryHeroSkeleton />}
            {!listLocation && view !== "discover" && view !== "friends" && (
              <ArchivePlaceholder view={view} month={month} collectionView={collectionView} />
            )}
          </PendingMain>}
    </div>
    <WorkspaceFooter />
  </div>;
  const pickerFilms = libraryMode === "sample" ? sampleMovies.filter(m =>     (m.title + " " + m.originalTitle + " " + (m.director ?? "")).toLowerCase().includes(pickerQuery.toLowerCase())) : pickerMovies;
  const allMyLogs = state.logs.filter(l => l.userId === state.userId);
  const ratings = Array.from(watchedRatings.values()).filter(rating => rating !== null);
  const averageRating = ratings.length ? (ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1) : "—";
  const reviewCount = overview?.reviewCount ?? allMyLogs.filter(log => log.review.trim().length > 0).length;
  let resultCount = films.length;
  if (overview && filter === "watched") resultCount = watchedResult?.totalResults ?? (searchTerm ? 0 : watchedRatings.size);
  if (needsWatchlistMovies) resultCount = watchlistIds.size;
  const watchedPageCount = Math.max(1, Math.ceil(resultCount / WATCHED_MOVIES_PER_PAGE));
  const currentWatchedPage = watchedResult?.page ?? Math.min(watchedPage, watchedPageCount);
  const watchlistPageCount = Math.max(1, Math.ceil(films.length / WATCHLIST_MOVIES_PER_PAGE));
  let firstFilmIndex = 0;
  let visibleFilms = films;
  if (filter === "watched") {
    firstFilmIndex = (currentWatchedPage - 1) * WATCHED_MOVIES_PER_PAGE;
    if (!overview) visibleFilms = films.slice(firstFilmIndex, firstFilmIndex + WATCHED_MOVIES_PER_PAGE);
  } else if (view === "discover" && filter === "watchlist") {
    const currentPage = Math.min(watchlistPage, watchlistPageCount);
    if (watchlistPage !== currentPage) setWatchlistPage(currentPage);
    firstFilmIndex = (currentPage - 1) * WATCHLIST_MOVIES_PER_PAGE;
    visibleFilms = films.slice(firstFilmIndex, firstFilmIndex + WATCHLIST_MOVIES_PER_PAGE);
  }

  const previousPageLayout = catalogPageLayout?.query === apiQuery ? catalogPageLayout : null;
  const catalogPagination = catalog.result?.status === "success" ? catalog.result.data.pagination : previousPageLayout;
  const isLoadingCatalog = isLiveCatalog && !catalog.result;
  let discoveryLoadingSlots = 0;
  if (needsWatchlistMovies && !error) {
    discoveryLoadingSlots = Math.min(watchlistIds.size, WATCHLIST_MOVIES_PER_PAGE);
  } else if (isWatchedPageLoading) {
    discoveryLoadingSlots = WATCHED_MOVIES_PER_PAGE;
  } else if (isLoadingCatalog) {
    discoveryLoadingSlots = previousPageLayout?.slots || 12;
  }
  let discoveryCount = resultCount.toString().padStart(2, "0");
  if (isLiveCatalog && catalogPagination) {
    const { totalResults } = catalogPagination;
    discoveryCount = locale === "ko" ? formatKoreanInteger(totalResults) : totalResults.toLocaleString(locale);
  }
  if ((isLoadingCatalog && !catalogPagination) || ((isWatchedPageLoading || needsWatchlistMovies) && searchTerm)) {
    discoveryCount = "…";
  }

  function changeCatalogPage(nextPage: number) {
    if (!catalogPagination || apiQuery !== searchTerm) return;
    setCatalogPageLayout({
      query: apiQuery,
      slots: Math.max(visibleFilms.length, previousPageLayout?.slots ?? 0),
      totalPages: catalogPagination.totalPages,
      totalResults: catalogPagination.totalResults,
    });
    scrollToCatalogOnPageChange.current = true;
    setPage(nextPage);
  }

  function changeSearchQuery(value: string) {
    catalog.setSearchInput(value);
    if (value.trim() === searchTerm) return;
    setCatalogPageLayout(null);
    setWatchedPage(1);
    setWatchlistPage(1);
  }
  function changeDiscoveryFilter(nextFilter: DiscoveryFilter) {
    if (nextFilter === filter) return;
    setFilter(nextFilter);
    setWatchedPage(1);
    setWatchlistPage(1);
  }
  function changeWatchlistPage(nextPage: number) {
    scrollToCatalogOnPageChange.current = true;
    setWatchlistPage(nextPage);
  }
  function changeWatchedPage(nextPage: number) {
    scrollToCatalogOnPageChange.current = true;
    setWatchedPage(nextPage);
  }
  async function openMovie(movieOrId: Movie | string, entry?: FilmLog, isNewRecord = false, initialDate?: string) {
    detailRequest.current?.abort();
    setOpeningRecord(null);
    const controller = new AbortController();
    detailRequest.current = controller;
    const movieId = typeof movieOrId === "string" ? movieOrId : movieOrId.id;
    let movie = typeof movieOrId === "string" ? movies.find(item => item.id === movieId) : movieOrId;
    let selectedEntry = entry ?? latestLogByMovieId.get(movieId);
    let movieLogs: FilmLog[] | undefined;
    let historyRevision: number | undefined;
    const hasRecord = !!selectedEntry || watchedRatings.has(movieId);
    const needsHistory = hasRecord || watchlistIds.has(movieId) || typeof movieOrId === "string";
    if (overview && !needsHistory) {
      movieLogs = [];
    } else if (!fullState && store.loadMovieHistory) {
      setOpeningRecord({ movieId, movie, showSavedRecord: !isNewRecord && hasRecord });
      const history = await store.loadMovieHistory(movieId, controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      setOpeningRecord(null);
      if (!history) {
        notify(t("관람 기록을 불러오지 못했어요. 다시 시도해 주세요."));
        return;
      }
      movieLogs = history.logs.filter(log => log.movieId === movieId);
      if (movieLogs.length > 0) historyRevision = history.revision;
      const storedMovie = history.catalog?.find(item => item.id === movieId);
      if (storedMovie?.detailLoaded || (storedMovie && !movie?.detailLoaded)) movie = storedMovie;
      selectedEntry = getLatestLogsByMovie(movieLogs, accountId ?? "")[0];
      if (hasRecord && !selectedEntry) {
        notify(t("이 영화의 관람 기록을 찾을 수 없어요."));
        return;
      }
    }
    if (!movie || (typeof movieOrId === "string" && !selectedEntry)) {
      notify(t("이 영화의 관람 기록을 찾을 수 없어요."));
      return;
    }
    setSelectedRecord({ movie, entry: isNewRecord ? undefined : selectedEntry, date: initialDate, movieLogs, historyRevision });

    if (movie.source !== "tmdb" || movie.detailLoaded) return;
    try {
      const movieDetails = normalizeMovie(await fetchMovieDetail(movie.id, controller.signal));
      if (!controller.signal.aborted) {
        setSelectedRecord(selection => selection && { ...selection, movie: movieDetails });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setSelectedRecord(null);
      notify(error instanceof Error ? error.message : t("영화 상세를 불러오지 못했어요."));
    }
  }
  function changeLibrary(mode: LibraryMode) {
    setCatalogPageLayout(null);
    setLibraryMode(mode);
    setPage(1);
    setPickerPage(1);
  }
  function abortPendingMovieDetails() {
    detailRequest.current?.abort();
    return true;
  }
  function closeRecord() {
    setSelectedRecord(null);
    clearMovieLinkFromWorkspace();
  }
  function toggleWatchlist(movie: Movie) {
    if (!user) {
      requestLogin({ kind: "bookmark", movie, query: isOnDiscoveryHome ? query : undefined, page });
      return;
    }
    return updateWatchlist(movie, !watchlistIds.has(movie.id));
  }
  async function updateWatchlist(movie: Movie, shouldSave: boolean) {
    if (!user || saving || bookmarkPending) return;
    if (isViewingWatchlist && !shouldSave) setRetainedWatchlistMovies(watchlistMovies);
    setBookmarkPending(true);
    try {
      const success = await saveWatchlist(movie, shouldSave);
      if (success) trackFeature(shouldSave ? "watchlist_added" : "watchlist_removed");
      if (success) {
        const title = locale === "ko" ? "‘" + movie.title + "’" + (hasFinalConsonant(movie.title) ? "을" : "를") : movie.title;
        notify(shouldSave ? t("보고 싶은 영화에 담았어요.") : t("{title} 보고 싶은 영화에서 뺐어요.", { title }));
      }
    } finally {
      setBookmarkPending(false);
    }
  }
  const watchlistControls = {
    isSaved: (movieId: string) => watchlistIds.has(movieId),
    isBusy: saving || bookmarkPending,
    onToggle: (movie: CatalogMovie) => toggleWatchlist(normalizeMovie(movie)),
  };
  function chooseFilm(date?: string) {
    if (!user) return requestLogin({ kind: "pick-movie", date });
    pickerCatalog.resetSearch();
    setPickerDate(date);
    setPicker(true);
  }
  async function saveLog(log: FilmLog) {
    if (!user) return requestLogin({ kind: "record-movie" });
    const movie = selectedRecord?.movie.id === log.movieId ? selectedRecord.movie : movies.find(movie => movie.id === log.movieId);
    if (!movie) return;
    const success = await saveRecord(movie, log, selectedRecord?.historyRevision);
    if (!success) return;
    trackFeature("record_saved");
    closeRecord(); notify(t("기록을 저장했어요."));
  }
  async function deleteLog(entry: FilmLog) {
    if (!user || entry.movieId !== selectedRecord?.movie.id) return;
    const deleted = await store.deleteRecord?.(entry, selectedRecord.historyRevision);
    if (!deleted) return;
    closeRecord();
    notify(t("관람 기록을 삭제했어요."));
  }

  async function refreshRecordHistory() {
    const latest = await store.refreshAfterConflict?.();
    if (latest) setSelectedRecord(current => current && { ...current, historyRevision: undefined });
    return latest ?? null;
  }
  async function downloadBackup() {
    if (!user) return requestLogin({ kind: "backup" });
    notify(t("사진을 포함한 기록 백업을 만들고 있어요."));
    try {
      const archive = fullState ?? await loadFullArchive?.();
      if (!archive) {
        notify(t("기록을 불러오지 못해 백업을 중단했어요."));
        return;
      }
      const [{ readAccountJournals }, { journalPhotoBackup }] = await Promise.all([
        import("@/lib/account-journals"),
        import("@/lib/journal-assets"),
      ]);
      const books = readAccountJournals(localStorage, archive.userId);
      const assetIds = Object.values(books ?? {}).flatMap(book =>
        book.pages.flatMap(page => page.items.flatMap(item => item.assetId ? [item.assetId] : [])),
      );
      const journalAssets = await journalPhotoBackup(assetIds);
      const backup = { ...archive, journals: { [archive.userId]: books }, journalAssets };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const download = document.createElement("a");
      download.href = url;
      download.download = "moviemo-backup.json";
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(t("사진까지 포함한 기록 백업을 저장했어요."));
    } catch {
      notify(t("사진 백업을 읽지 못했어요. 이 브라우저의 저장 공간을 확인해 주세요."));
    }
  }
  function shiftMonth(offset: number) {
    const [selectedYear, selectedMonthNumber] = month.split("-").map(Number);
    const nextDate = new Date(selectedYear, selectedMonthNumber - 1 + offset, 1);
    changeDiaryMonth(`${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, "0")}`);
  }
  const sortedLogs = sortLogs(myLogs, "rating");
  const monthLogs = allMyLogs.filter(l => l.watchedOn.startsWith(month));
  const selectedDayLogs = allMyLogs.filter(l => l.watchedOn === selectedDay);


  const listContent = listLocation && (
    <ListDiscovery
      key={state.userId}
      userId={user?.id ?? null}
      directoryRef={listDirectory}
      {...listLocation}
      initialList={initialList}
      Detail={entryTab.ListDetail}
      onLogin={requestLogin}
      onOpen={openMovie}
      watchedRatings={watchedRatings}
      watchlist={watchlistControls}
    />
  );
  // 공개 주소는 목록 코드도 함께 받는다. 로딩 화면 뒤에 첫 HTML을 숨기지 않는다.
  const listBrowser = !listContent || entryTab.ListDiscovery
    ? listContent
    : <Suspense fallback={<DiscoveryPlaceholder />}>{listContent}</Suspense>;
  const activeCollectionView = listLocation?.saved ? "lists" : collectionView;
  const workspaceContent = <>
    <WorkspaceHeader
      user={user}
      profile={profile}
      socialSummary={socialSummary}
      accountLoading={profileLoading}
      view={view}
      navigate={navigate}
      onOpenCollectionRecords={openCollectionRecords}
      saving={saving}
      stats={fullState || overview ? { ratedMovies: ratings.length, reviews: reviewCount } : undefined}
      onRequestStats={loadDiscoveryOverview}
      onOpenMovie={movie => openMovie(movie)}
      guestLoginLink={guestLoginLink}
    />
    {isGuest && view !== "themes" && <GuestNotice />}
    {storageError && <p className={styles.storageWarning} role="alert">{t("브라우저 저장소에 접근할 수 없어 새로고침 시 기록이 사라질 수 있어요.")}</p>}
    {error && !isRecordVisible && !needsWatchlistMovies && <div className={styles.storageWarning} role="alert">{error} <button onClick={reload} disabled={saving}>{t("최신 기록 불러오기")}</button></div>}
    {saving && <p className="sr-only" role="status">{t("기록을 저장하는 중입니다…")}</p>}
    <main id="main" className={styles.main}>
      <div className={styles.viewPane} data-dir={pane.dir} key={view}>
      {(view === "discover" || listLocation?.listId) && listBrowser}
      {isOnDiscoveryHome && <>
        {user ? (
          <TasteHero
            key={state.userId}
            user={state.userId}
            movies={movies}
            logs={state.logs}
            latestLogs={myLogs}
            fallback={<DiscoveryHeroSkeleton />}
            preview={overview?.hero}
            revision={overview?.revision}
            loadRemainingTopFilms={loadRemainingTopFilms}
            loadFullArchive={loadFullArchive}
            archiveError={error}
            watchlist={watchlistControls}
            onSeeRecommendations={() => navigate("themes")}
            onRecord={() => chooseFilm()}
            onDismissGuide={guide.step === "start" ? guide.dismiss : undefined}
            onOpenMovie={movieId => openMovie(movieId)}
            onOpenRecommendedMovie={movie => openMovie(normalizeMovie(movie))}
            onDiary={openDiaryMonth}
          />
        ) : (
          <GuestTasteHero onRecord={() => chooseFilm()} onDiary={openDiaryMonth} />
        )}
        {!isGuest && <div className={styles.archiveStrip}>
          <span className={styles.stripTitle}><span className={styles.liveDot} />{accountName}’s ARCHIVE</span>
          <span><strong>{watchedRatings.size.toString().padStart(2, "0")}</strong>{t("기록한 영화")}</span>
          <span><strong>{averageRating}</strong>{t("나의 평균 별점")}</span>
          <span><strong>{watchlistIds.size.toString().padStart(2, "0")}</strong>{t("보고 싶은 영화")}</span>
        </div>}
        <Suspense fallback={<PreviewPlaceholder />}>
          <ListDiscovery key={state.userId} userId={user?.id ?? null}
            directoryRef={listDirectory} watchedRatings={watchedRatings} />
        </Suspense>
        <section ref={discoverySectionRef} className={styles.discoverSection} aria-labelledby="discover-title">
          <div className={styles.sectionHeading}>
            <div>
              <h2 id="discover-title">{t("영화 둘러보기")}{!showPersonalLogin && <span>({discoveryCount})</span>}</h2>
            </div>
            <label className={styles.search}>
              <Search size={18} />
              <input aria-label={t("영화 검색")} placeholder={libraryMode === "tmdb" ? t("영화 제목 검색") : t("예시 영화 제목, 감독 검색")}
                maxLength={100} value={query} onChange={event => changeSearchQuery(event.target.value)} />
              {query && <button aria-label={t("검색 지우기")} onClick={() => changeSearchQuery("")}>×</button>}
            </label>
          </div>
          {libraryMode === "sample" && <CatalogMode mode={libraryMode} onChange={changeLibrary} />}
          <div className={styles.filterBar}>
            <SlidingGroup className={styles.movieFilters} label={t("영화 필터")} value={filter}>
              {discoveryFilters.map(({ id, label }) => (
                <button key={id} aria-pressed={filter === id} onClick={() => changeDiscoveryFilter(id)}>
                  {t(label)}{user && id !== "all" && <i>{id === "watched" ? watchedRatings.size : watchlistIds.size}</i>}
                </button>
              ))}
            </SlidingGroup>
            {filter === "all" && libraryMode === "tmdb" && !query.trim() && !apiQuery && <span className={styles.catalogOrdering}>{t("{country} 공개작 · TMDB 인기순", { country: getRegionName(region, locale) })}</span>}
          </div>
          {showPersonalLogin && (
            <div className={guestStyles.notice}>
              <p>{filter === "watched"
                ? t("로그인하면 내가 본 영화와 별점을 모아볼 수 있어요.")
                : t("로그인하면 찜한 영화를 다른 기기에서도 볼 수 있어요.")}</p>
              <button type="button" className={guestStyles.action}
                onClick={() => requestLogin({ kind: "filter", filter, query })}>
                {t("로그인하고 내 목록 보기")}
              </button>
            </div>
          )}
          <DiscoveryPageFrame
            enabled={isLiveCatalog || filter !== "all"}
            listRef={catalogListRef}
            deferArtwork={isLiveCatalog}
            wasApproached={catalogWasApproached}
            loadingSlots={discoveryLoadingSlots}
            feedback={isLiveCatalog && !isLoadingCatalog && (
              catalog.result?.status !== "success"
                ? <CatalogFeedback result={catalog.result} onRetry={catalog.retry} onDemo={() => changeLibrary("sample")} />
                : visibleFilms.length === 0 && <Empty title={t("찾는 영화가 없어요")}>{t("다른 영화 제목으로 검색해 보세요.")}</Empty>
            )}
          >
            {showArtwork => visibleFilms.map((movie, index) => {
              const watchedRating = watchedRatings.get(movie.id);
              const saved = watchlistIds.has(movie.id);
              return (
                <article className={styles.movieCard} key={movie.id}>
                  <button className={styles.posterButton}
                    onClick={() => openMovie(movie)} aria-label={t("{title} 기록 열기", { title: movie.title })}>
                    {showArtwork && (
                      <Image width={300} height={450} sizes="(max-width: 640px) 45vw, 240px" src={movie.poster} alt={t("{title} 포스터", { title: movie.title })} />
                    )}
                    <span className={styles.posterNumber}>{String(firstFilmIndex + index + 1).padStart(2, "0")}</span>
                    {showArtwork && <span className={styles.posterHover}>VIEW THE SCENE <ArrowUpRight size={19} /></span>}
                    {watchedRating !== undefined && <span className={styles.watchedLabel}>{t("기록함")}{watchedRating !== null && <b>★ {watchedRating.toFixed(1)}</b>}</span>}
                  </button>
                  <div className={styles.movieTitle}>
                    <button onClick={() => openMovie(movie)} title={movie.title}>{movie.title}</button>
                    <button className={styles.bookmark} aria-label={`${movie.title} ${saved ? t("보고 싶은 영화에서 빼기") : t("보고 싶은 영화에 저장")}`}
                      aria-pressed={saved} aria-disabled={saving || bookmarkPending} onClick={() => toggleWatchlist(movie)}>
                      {showArtwork && <Bookmark size={17} fill={saved ? "currentColor" : "none"} />}
                    </button>
                  </div>
                  <p>{movie.year ?? t("개봉일 미정")}<span>·</span>{movie.director ?? movie.genres.map(genre => t(genre)).join(" / ")}</p>
                </article>
              );
            })}
          </DiscoveryPageFrame>
          {usesRemoteWatchedPage && watchedMovies.error && <div role="alert">{watchedMovies.error} <button onClick={watchedMovies.retry}>{t("다시 불러오기")}</button></div>}
          {needsWatchlistMovies && error && <div role="alert">{error} <button onClick={reload} disabled={saving}>{t("다시 불러오기")}</button></div>}
          {!showPersonalLogin && !isLiveCatalog && !needsWatchlistMovies && !isWatchedPageLoading && !(usesRemoteWatchedPage && watchedMovies.error) &&
            films.length === 0 && (
            <Empty title={t("찾는 영화가 없어요")}>{t("다른 영화 제목으로 검색해 보세요.")}</Empty>
          )}
          {user && filter === "watched" && <CatalogPagination label={t("내가 본 영화 페이지")} totalPages={watchedPageCount} page={currentWatchedPage} onChange={changeWatchedPage} />}
          {user && filter === "watchlist" && <CatalogPagination label={t("보고 싶은 영화 페이지")} totalPages={watchlistPageCount} page={watchlistPage} onChange={changeWatchlistPage} />}
          {isLiveCatalog && <CatalogPagination totalPages={catalogPagination?.totalPages ?? 0} page={page} onChange={changeCatalogPage} />}
        </section>
      </>}

      {view === "diary" && (
        <DiaryPage
          month={month}
          actions={{
            recordCount: monthLogs.length,
            addRecord: () => chooseFilm(),
            shiftMonth,
            showCurrentMonth: () => changeDiaryMonth(getTodayInSeoul().slice(0, 7)),
            saveCalendar: () => setIsMonthImageDialogOpen(true),
          }}
        >
          <FilmCalendar
            month={month}
            logs={state.logs}
            movies={movies}
            user={state.userId}
            covers={state.calendarCovers?.[state.userId]}
            onDay={setSelectedDay}
          />
        </DiaryPage>
      )}

      {view === "collection" && !listLocation?.listId && <CollectionFrame
        view={activeCollectionView}
        isGuest={isGuest}
        onChange={changeCollectionView}
      >
        {activeCollectionView === "lists" && <>
          <SlidingGroup className={listStyles.collectionTabs} label={t("내 리스트")} value={listLocation?.saved ? "saved" : "created"}>
            <button aria-pressed={!listLocation?.saved} onClick={() => changeCollectionView("lists")}>{t("내가 만든 리스트")}</button>
            <a href="#saved-lists" aria-current={listLocation?.saved ? "page" : undefined}>{t("저장한 리스트")}</a>
          </SlidingGroup>
          {listBrowser ?? (user
            ? <FilmLists key={state.userId} userId={state.userId} watchedMovies={watchedMoviesForLists} watchedLogs={myLogs} onOpen={openMovie} />
            : <div className={listStyles.empty}><button onClick={() => requestLogin({ kind: "new-list" })}>{t("로그인하고 내 리스트 만들기")}</button> · <a href="#lists">{t("영화 리스트 둘러보기")}</a></div>)}
        </>}
        {activeCollectionView === "diary" && <FilmJournals key={state.userId} movies={movies} logs={sortedLogs} user={state.userId} />}
        {activeCollectionView === "vhs" && (
          <VhsArchive
            key={`${state.userId}:${recordFilter}`}
            movies={movies}
            logs={state.logs}
            user={state.userId}
            filter={recordFilter}
            onShowAll={() => setRecordFilter("all")}
            onOpen={openMovie}
            onRewatch={movie => openMovie(movie, undefined, true)}
            onFirstRecord={isGuest ? () => chooseFilm() : undefined}
          />
        )}
        {activeCollectionView === "tier" && <TopicTierLists key={state.userId} userId={state.userId} watchedMovies={watchedMoviesForLists} watchedLogs={myLogs} registerGuestLoginHandler={registerGuestTierLoginHandler} />}
      </CollectionFrame>}

      {view === "themes" && <section className={styles.pageSection}>
        {myLogs.length === 0 ? (
          <FirstRecordPrompt onRecord={() => chooseFilm()} />
        ) : (
          <RecommendationPage
            key={state.userId}
            movies={movies}
            logs={myLogs}
            watchlist={watchlistControls}
            onOpenMovie={movie => openMovie(normalizeMovie(movie))}
            onRecord={() => chooseFilm()}
          />
        )}
      </section>}

      {view === "friends" && (member ? (
        <FriendsTab
          key={state.userId}
          userId={state.userId}
          {...socialSummary}
          onOpenMovie={movie => openMovie(movie)}
        />
      ) : (
        <PublicCommunity
          onMovie={movie => openMovie(movie)}
          groupHash={parseGroupLocation(locationHash) ? locationHash : "#friends/groups"}
          onRecord={() => chooseFilm()}
        />
      ))}
      {view === "print" && (
        <PrintRoom key={state.userId} movies={movies} logs={myLogs} user={accountName} notify={notify}
          userId={user?.id} onLogin={requestLogin} onRecord={() => chooseFilm()} />
      )}
      </div>
    </main>
    {isGuest && view === "themes" && <GuestNotice />}
  </>;

  return <div className={styles.app}>
    <div className={view === "friends" || view === "themes" ? styles.viewportFrame : styles.workspaceFrame}>
      {workspaceContent}
    </div>
    <WorkspaceFooter onDownloadBackup={downloadBackup} />
    {toast && <div className={styles.toast} role="status"><Check size={17} />{toast}</div>}
    {picker && (
      <Modal title={t("어떤 영화를 봤나요?")} onClose={() => setPicker(false)}>
        {libraryMode === "sample" && <CatalogMode mode={libraryMode} onChange={changeLibrary} />}
        <label ref={searchField} className={styles.search}>
          <Search size={18} />
          <input
            autoFocus={guide.step !== "search"}
            onFocus={guide.step === "search" ? guide.showResults : undefined}
            aria-label={t("기록할 영화 검색")}
            placeholder={libraryMode === "tmdb" ? t("영화 제목 검색") : t("예시 영화 제목 또는 감독")}
            maxLength={100}
            value={pickerQuery}
            onChange={event => pickerCatalog.setSearchInput(event.target.value)}
          />
        </label>
        {guide.step === "search" && (
          <RecordHint step="search" target={searchField} onDismiss={guide.dismiss} onShowResults={guide.showResults} />
        )}
        {libraryMode === "tmdb" && (
          <CatalogFeedback result={pickerCatalog.result} onRetry={pickerCatalog.retry} onDemo={() => changeLibrary("sample")} />
        )}
        {(libraryMode === "sample" || pickerCatalog.result?.status === "success") && (
          <div className={styles.pickerList}>
            {pickerFilms.map(movie => (
              <button key={movie.id} onClick={() => {
                setPicker(false);
                openMovie(movie, undefined, true, pickerDate);
              }}>
                <Image width={38} height={55} sizes="38px" src={movie.poster} alt="" />
                <span>
                  <strong>{movie.title}</strong>
                  <small>{[movie.year ?? t("개봉일 미정"), movie.director].filter(Boolean).join(" · ")}</small>
                </span>
                <Plus size={19} />
              </button>
            ))}
            {pickerFilms.length === 0 && <p className={styles.helper}>{t("찾는 영화가 없어요. 다른 제목을 입력해 주세요.")}</p>}
          </div>
        )}
        {libraryMode === "tmdb" && pickerCatalog.result?.status === "success" && (
          <CatalogPagination totalPages={pickerCatalog.result.data.pagination.totalPages} page={pickerPage} onChange={setPickerPage} />
        )}
      </Modal>
    )}
    {openingRecord ? (
      <RecordDialog
        key={recordDialogKey(openingRecord.movieId, openingRecord.showSavedRecord)}
        pending={openingRecord}
        beforeClose={abortPendingMovieDetails}
        onClose={() => setOpeningRecord(null)}
      />
    ) : isRecordVisible && (
      <RecordDialog
        key={recordDialogKey(selectedRecord.movie.id, !!selectedRecord.entry)}
        readOnly={!user}
        onLogin={() => requestLogin({ kind: "record-movie" })}
        watchlist={{
          saved: watchlistControls.isSaved(selectedRecord.movie.id),
          busy: watchlistControls.isBusy,
          onToggle: () => watchlistControls.onToggle(selectedRecord.movie),
        }}
        beforeClose={abortPendingMovieDetails}
        onClose={closeRecord}
        movie={selectedRecord.movie}
        movies={movies}
        personal
        saving={saving}
        saveError={error}
        onRefreshArchive={store.refreshAfterConflict && refreshRecordHistory}
        entry={selectedRecord.entry}
        initialDate={selectedRecord.date}
        state={!fullState && selectedRecord.movieLogs ? { ...state, logs: selectedRecord.movieLogs } : state}
        watchedRatings={overview ? watchedRatings : undefined}
        onSave={saveLog}
        onDelete={store.deleteRecord ? deleteLog : undefined}
        onDismissGuide={guide.step === "record" ? guide.dismiss : undefined}
        onRecommend={() => navigate("friends")}
        onRewatch={() => setSelectedRecord({ ...selectedRecord, entry: undefined, date: getTodayInSeoul() })}
        onComment={(body, spoiler) => update(archive => ({
          ...archive,
          comments: [...archive.comments, {
            id: newId(),
            userId: archive.userId,
            movieId: selectedRecord.movie.id,
            scope: "public",
            body,
            spoiler,
            score: myLogs.find(filmLog => filmLog.movieId === selectedRecord.movie.id)?.rating ?? null,
            createdAt: new Date().toISOString(),
          }],
        }))}
      />
    )}
    {loginPrompt && (
      <WorkspaceLogin request={loginPrompt} fromRecordLink={!!loginPrompt.fromRecordLink} onClose={() => setLoginPrompt(null)} />
    )}
    {confirmBackup && (
      <Modal title={t("기록 백업하기")} onClose={() => setConfirmBackup(false)}>
        <p className={guestStyles.purpose}>{t("사진을 포함한 나의 기록을 이 기기에 저장합니다.")}</p>
        <button type="button" className={guestStyles.action} onClick={() => {
          setConfirmBackup(false);
          void downloadBackup();
        }}>{t("백업 파일 다운로드")}</button>
      </Modal>
    )}
    {isMonthImageDialogOpen && <MonthImageDialog summary={buildMonthSummary({ month, logs: allMyLogs, userId: state.userId, coverLogIds: state.calendarCovers?.[state.userId] })} movies={movies} userName={accountName} onClose={() => setIsMonthImageDialogOpen(false)} />}
    {selectedDay && (
      <Modal
        title={t("{month}월 {day}일의 장면", {
          month: formatMonth(Number(selectedDay.slice(5, 7)), locale),
          day: Number(selectedDay.slice(8)),
        })}
        onClose={() => setSelectedDay(null)}
      >
        <DayRecords
          date={selectedDay}
          logs={state.logs}
          movies={movies}
          user={state.userId}
          covers={state.calendarCovers?.[state.userId]}
          onCover={logId => update(archive => ({
            ...archive,
            calendarCovers: {
              ...archive.calendarCovers,
              [state.userId]: { ...archive.calendarCovers?.[state.userId], [selectedDay]: logId },
            },
          }))}
          onOpen={(movie, log) => {
            setSelectedDay(null);
            openMovie(movie, log);
          }}
        />
        {selectedDayLogs.length === 0 && (
          <Empty title={t("아직 붙이지 않은 포스터")}>{t("이날 본 영화가 있다면 기록해 보세요.")}</Empty>
        )}
        <button
          className={`${styles.blackButton} ${styles.dayAction}`}
          disabled={selectedDay > getTodayInSeoul()}
          onClick={() => {
            chooseFilm(selectedDay);
            if (!isGuest) setSelectedDay(null);
          }}
        >
          <Plus size={17} />
          {selectedDay > getTodayInSeoul() ? t("관람 후에 기록할 수 있어요") : t("이 날짜에 영화 기록")}
        </button>
      </Modal>
    )}
  </div>;
}
