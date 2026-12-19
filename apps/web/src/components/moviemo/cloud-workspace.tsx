"use client";

import Image from "next/image";
import { AnalyticsPreferences } from "@/components/analytics/analytics-preferences";
import { trackFeature } from "@/lib/analytics/events";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-screen";
import { PublicCommunity } from "@/components/public/public-community";
import dynamic from "next/dynamic";
import { movies as sampleCatalog } from "@/data/movies";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { ArrowRight, ArrowUpRight, Bookmark, BookOpen, CalendarDays, ChartPie, Check, ChevronLeft, ChevronRight, Compass, ImageDown, LibraryBig, List, Users, Plus, Printer, Search, SlidersHorizontal } from "lucide-react";
import type { TasteCardFilmTitle } from "@/lib/taste-card-details";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import type { Movie as CatalogMovie } from "@/types/movie";
import { getLatestLogsByMovie, newId, getTodayInSeoul, type FilmLog, type SceneState } from "@/lib/scene-store";
import { readAccountJournals } from "@/lib/account-journals";
import { isFriendsLocation } from "@/lib/group-navigation";
import { getSceneLogBridge } from "@/lib/native-webview";
import { Empty, Modal } from "./ui";
import { normalizeMovie, mergeMovieCatalog } from "@/lib/archive-movies";
import { hasFinalConsonant } from "@/lib/korean";
import { WATCHED_MOVIES_PER_PAGE, type DiscoveryOverview } from "@/types/discovery";
import { useWatchedMoviesPage } from "@/hooks/use-watched-movies-page";
import { useMovies } from "@/hooks/use-movies";
import { fetchMovieDetail } from "@/lib/api/movies";
import { MainNav } from "./main-nav";
import { sortLogs } from "@/lib/tier-view";
import { Segmented } from "./segmented";
import { TasteHero } from "./taste-hero";
import { RecommendationPage } from "./recommendation-page";
import { RecordDialog } from "./record-dialog";
import { WorkspaceSkeleton } from "./workspace-skeleton";
import { FilmCalendar, DayRecords } from "./film-calendar";
import { buildMonthSummary } from "@/lib/month-summary";
import { CatalogMode, CatalogFeedback, CatalogPagination, type LibraryMode } from "./catalog-controls";
import { DiscoveryPageFrame } from "./discovery-page-frame";
import styles from "./moviemo.module.css";
import type { User } from "@supabase/supabase-js";
import { AuthControls } from "@/components/auth/auth-controls";
import { GlobalSearch } from "@/components/search/global-search";
import { useOwnProfile } from "@/hooks/use-own-profile";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { RequestBadge } from "@/components/social/request-badge";
import { useSocialSummary } from "@/hooks/use-social-summary";
import type { OwnProfile, SocialSummary } from "@/types/social";
import { loginHref } from "@/lib/supabase/auth-return-path";

// Keep editors and secondary views out of the discovery bundle.
const PrintRoom = dynamic(() => import("./print-room").then(module => module.PrintRoom), { loading: () => <LoadingIndicator /> });
const FilmLists = dynamic(() => import("./film-lists").then(module => module.FilmLists), { loading: () => <LoadingIndicator /> });
const VhsArchive = dynamic(() => import("./collection-views").then(module => module.VhsArchive), { loading: () => <LoadingIndicator /> });
const TopicTierLists = dynamic(() => import("./topic-tier-lists").then(module => module.TopicTierLists), { loading: () => <LoadingIndicator /> });
const MonthImageDialog = dynamic(() => import("./month-image-dialog").then(module => module.MonthImageDialog));
const FilmJournals = dynamic(() => import("./film-journal").then(module => module.FilmJournals), { loading: () => <LoadingIndicator /> });
const FriendsTab = dynamic(() => import("@/components/social/friends-tab").then(module => module.FriendsTab), { loading: () => <LoadingIndicator /> });
const UserProfileDialog = dynamic(() => import("@/components/social/user-profile-dialog").then(module => module.UserProfileDialog), { loading: () => <LoadingIndicator /> });

const sampleMovies = sampleCatalog.map(normalizeMovie);
const WATCHLIST_MOVIES_PER_PAGE = 20;
const discoveryFilters = [
  { id: "all", label: "전체 영화" },
  { id: "watched", label: "내가 본 영화" },
  { id: "watchlist", label: "보고 싶은 영화" },
] as const;
type DiscoveryFilter = (typeof discoveryFilters)[number]["id"];

type WorkspaceStore = {
  state: SceneState | null;
  overview?: DiscoveryOverview;
  loadDiscoveryOverview?: () => void;
  loadFullArchive?: () => Promise<SceneState | null>;
  loadRemainingTopFilms?: (revision: number, signal: AbortSignal) => Promise<TasteCardFilmTitle[]>;
  update: (fn: (state: SceneState) => SceneState) => Promise<boolean>;
  saveRecord: (movie: Movie, log: FilmLog) => Promise<boolean>;
  saveWatchlist: (movie: Movie, saved: boolean) => Promise<boolean>;
  storageError?: boolean;
  saving?: boolean;
  error?: string | null;
  reload?: () => void;
};

const views = [
  { id: "discover", label: "발견", short: "발견", icon: Compass }, { id: "diary", label: "관람일지", short: "일지", icon: CalendarDays },
  { id: "collection", label: "컬렉션", short: "컬렉션", icon: LibraryBig }, { id: "themes", label: "테마별 취향", short: "취향", icon: ChartPie }, { id: "friends", label: "친구들", short: "친구", icon: Users },
] as const;type View = (typeof views)[number]["id"] | "print";

// 연도별 꾸미기 다이어리는 잠시 숨김. 되살리는 방법: docs/hidden-features.md
const IS_FILM_JOURNAL_VISIBLE = false;
const collectionTabs = [
  { id: "vhs", label: "기록", icon: List },
  { id: "lists", label: "내 리스트", icon: LibraryBig },
  ...(IS_FILM_JOURNAL_VISIBLE ? [{ id: "diary", label: "다이어리", icon: BookOpen }] : []),
  { id: "tier", label: "티어표 만들기", icon: SlidersHorizontal },
];
const nativeCollectionTabs = collectionTabs.filter(tab => tab.id !== "diary");

function subscribeView(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
function subscribeNativeBridge(listener: () => void) {
  window.addEventListener("scenelog-bridge-ready", listener);
  return () => window.removeEventListener("scenelog-bridge-ready", listener);
}
function readView(): View {
  const hash = window.location.hash.slice(1);
  if (isFriendsLocation(window.location.hash)) return "friends";
  return [...views.map(v => v.id), "print"].includes(hash) ? hash as View : "discover";
}

function WorkspaceHeader({ user, view, navigate, saving = false, stats, onRequestStats, onOpenMovie, profile, socialSummary, accountLoading = false, onGuestLogin }: {
  user: User | null; view: View; navigate: (view: View) => void; saving?: boolean;
  stats?: { ratedMovies: number; reviews: number };
  onRequestStats?: () => void;
  onOpenMovie?: (movie: Movie) => void;
  profile?: OwnProfile; socialSummary: SocialSummary; accountLoading?: boolean;
  onGuestLogin?: (sameTab: boolean) => string | null | undefined;
}) {
  const [profileId, setProfileId] = useState<string | null>(null);
  const member = user?.is_anonymous ? null : user;
  const { incomingRequests, incomingGroupInvitations } = socialSummary;
  const notificationCount = incomingRequests + incomingGroupInvitations;

  function handleGuestLogin(event: MouseEvent<HTMLAnchorElement>) {
    const sameTab = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0);
    const returnPath = onGuestLogin?.(sameTab);
    if (returnPath === null) {
      event.preventDefault();
      return;
    }
    if (!returnPath) return;
    const destination = loginHref(returnPath);
    if (sameTab) {
      event.preventDefault();
      window.location.assign(destination);
    } else {
      event.currentTarget.href = destination;
    }
  }

  function renderAccountControls() {
    if (member) {
      return (
        <AuthControls
          user={member}
          profile={profile}
          loading={accountLoading}
          disabled={saving}
          stats={stats}
          onRequestStats={onRequestStats}
          onOpenCollection={() => navigate("collection")}
        />
      );
    }
    if (!user) {
      return <Link className={styles.blackButton} href="/login" onClick={handleGuestLogin}>로그인</Link>;
    }
    const className = `${styles.blackButton} ${styles.accountLink}`;
    if (saving) return <button className={className} disabled>계정 연동</button>;
    const returnPath = view === "discover" ? "/app" : `/app#${view}`;
    return <Link className={className} href={loginHref(returnPath)} prefetch={false}>계정 연동</Link>;
  }

  return <>
    <div className={styles.topLine}><span>A PERSONAL FILM ARCHIVE.</span><span>COLLECT SCENES. KEEP YOUR POINT OF VIEW.</span><span>MY CLOUD ARCHIVE <i /></span></div>
    <header className={styles.header}><div className={styles.headerInner}>
      <a href="#discover" className={styles.logo} onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate("discover");
      }} aria-label="Moviemo 홈"><span className={styles.logoMark}><i /><i /><i /><i /></span>Moviemo</a>
      <MainNav items={views} view={view} navigate={navigate} extra={item => item.id === "friends" && notificationCount > 0 ? <>
        <RequestBadge count={notificationCount} />
        {incomingRequests > 0 && <span className="sr-only">받은 친구 요청 {incomingRequests}개</span>}
        {incomingGroupInvitations > 0 && <span className="sr-only">받은 그룹 초대 {incomingGroupInvitations}개</span>}
      </> : null} />
      <div className={styles.headerActions}>
        <button className={`${styles.printNav} ${view === "print" ? styles.activePrintNav : ""}`} aria-label="프린트룸" onClick={() => navigate("print")}>
          <Printer size={17} /><span>프린트룸</span>
        </button>
        {member && onOpenMovie
          ? <GlobalSearch userId={member.id} onMovie={onOpenMovie} onUser={setProfileId} />
          : <Link className={styles.printNav} href="/films" aria-label="영화 검색"><Search size={19} /></Link>}
        {renderAccountControls()}
      </div>
    </div></header>
    {member && profileId && onOpenMovie && <UserProfileDialog key={profileId} userId={member.id} profileId={profileId} onClose={() => setProfileId(null)} onMovie={onOpenMovie} />}
  </>;
}

export function CloudWorkspace({ user, store }: { user: User; store: WorkspaceStore }) {
  return <MoviemoWorkspace store={store} user={user} />;
}
const guestState: SceneState = { version: 1, userId: "", logs: [], catalog: [], watchlist: [], friends: [], recommendations: [], groups: [], comments: [] };
const guestStore: WorkspaceStore = { state: guestState, update: async () => false, saveRecord: async () => false, saveWatchlist: async () => false };
export function GuestWorkspace({ checkingSession = false }: { checkingSession?: boolean }) {
  return <MoviemoWorkspace store={guestStore} user={null} checkingSession={checkingSession} />;
}

function MoviemoWorkspace({ store, user, checkingSession = false }: { store: WorkspaceStore; user: User | null; checkingSession?: boolean }) {
  const { state: fullState, overview, loadDiscoveryOverview, loadFullArchive, loadRemainingTopFilms, update, saveRecord, saveWatchlist, storageError, saving = false, error, reload } = store;
  const isAnonymous = user?.is_anonymous === true;
  const memberId = isAnonymous ? undefined : user?.id;
  const { profile, loading: profileLoading } = useOwnProfile(memberId);
  const socialSummary = useSocialSummary(memberId);
  const accountName = isAnonymous ? "게스트" : profile?.displayName || user?.user_metadata?.full_name || "나의 계정";
  const view = useSyncExternalStore(subscribeView, readView, () => "discover" as View);
  const isNativeApp = useSyncExternalStore(subscribeNativeBridge, () => getSceneLogBridge() !== null, () => false);
  // Moving to a menu further right slides the page in from the right, and the other way round. Derived while rendering, so no ref is read.
  const [pane, setPane] = useState<{ view: View; dir: "forward" | "back" | "fade" }>({ view, dir: "fade" });
  if (pane.view !== view) {
    const order = [...views.map(item => item.id), "print"] as View[];
    setPane({ view, dir: order.indexOf(view) > order.indexOf(pane.view) ? "forward" : "back" });
  }
  const [loginPrompt, setLoginPrompt] = useState<"workspace" | "record-link" | null>(null);
  const requireLogin = () => {
    if (user) return false;
    if (selectedRecord) {
      const url = new URL(location.href);
      url.searchParams.set("movie", selectedRecord.movie.id);
      history.replaceState(null, "", url);
    }
    setLoginPrompt("workspace"); return true;
  };
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<DiscoveryFilter>("all");
  const [watchedPage, setWatchedPage] = useState(1);
  const [watchlistPage, setWatchlistPage] = useState(1);
  const [retainedWatchlistMovies, setRetainedWatchlistMovies] = useState<Movie[] | null>(null);
  const [pendingBookmark, setPendingBookmark] = useState<{ movieId: string; saved: boolean } | null>(null);
  const isViewingWatchlist = view === "discover" && filter === "watchlist" && !!fullState;
  if (!isViewingWatchlist && retainedWatchlistMovies) setRetainedWatchlistMovies(null);
  const focusWatchedPage = useRef(false);
  const firstWatchedPosterRef = useRef<HTMLButtonElement>(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<{ movie: Movie; entry?: FilmLog; date?: string } | null>(null);
  const [picker, setPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerDate, setPickerDate] = useState<string | undefined>();
  const [month, setMonth] = useState(() => getTodayInSeoul().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [isMonthImageDialogOpen, setIsMonthImageDialogOpen] = useState(false);
  const [selectedCollectionView, setSelectedCollectionView] = useState("vhs");
  const visibleCollectionTabs = isNativeApp ? nativeCollectionTabs : collectionTabs;
  const collectionView = !isAnonymous && visibleCollectionTabs.some(tab => tab.id === selectedCollectionView)
    ? selectedCollectionView
    : "vhs";
  const guestTierLoginHandler = useRef<((sameTab: boolean) => string | null) | null>(null);
  const registerGuestTierLoginHandler = useCallback((handler: ((sameTab: boolean) => string | null) | null) => {
    guestTierLoginHandler.current = handler;
  }, []);
  const prepareGuestTierLogin = useCallback((sameTab: boolean) => guestTierLoginHandler.current?.(sameTab), []);
  useEffect(() => {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.hash !== "#collection" || currentUrl.searchParams.get("collection") !== "tier") return;
    // Apply the return destination after hydration, without changing the normal default tab.
    let isMounted = true;
    queueMicrotask(() => {
      if (isMounted) {
        setSelectedCollectionView("tier");
      }
    });
    return () => { isMounted = false; };
  }, []);
  const [libraryMode, setLibraryMode] = useState<LibraryMode>("tmdb");
  const [page, setPage] = useState(1);
  const discoverySectionRef = useRef<HTMLElement>(null);
  const catalogListRef = useRef<HTMLElement>(null);
  const scrollToCatalogOnPageChange = useRef(false);
  useLayoutEffect(() => {
    if (!scrollToCatalogOnPageChange.current) return;
    scrollToCatalogOnPageChange.current = false;
    // 짧은 페이지에서 돌아올 때도 새 스켈레톤이 차지하는 높이를 기준으로 이동한다.
    catalogListRef.current?.focus({ preventScroll: true });
    discoverySectionRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [page, watchlistPage]);
  const [catalogPageLayout, setCatalogPageLayout] = useState<{
    query: string;
    slots: number;
    totalPages: number;
    totalResults: number;
  } | null>(null);
  const [pickerPage, setPickerPage] = useState(1);
  const [apiQuery, setApiQuery] = useState("");
  const [pickerApiQuery, setPickerApiQuery] = useState("");
  const [isOpeningRecord, setIsOpeningRecord] = useState(false);
  const detailRequest = useRef<AbortController | null>(null);
  const isGuest = !user;
  useEffect(() => {
    if (checkingSession) return;
    const url = new URL(location.href);
    const id = url.searchParams.get("movie");
    if (!id) return;
    const sample = sampleMovies.find(movie => movie.id === id);
    if (!sample && !/^[1-9]\d*$/.test(id)) return;
    const startRecording = url.searchParams.get("action") === "record";
    const controller = new AbortController();
    detailRequest.current = controller;
    if (startRecording) {
      queueMicrotask(() => {
        if (controller.signal.aborted) return;
        const currentUrl = new URL(location.href);
        currentUrl.searchParams.delete("action");
        history.replaceState(null, "", currentUrl);
        if (isGuest) setLoginPrompt("record-link");
      });
    }
    const details = sample ? Promise.resolve(sample) : fetchMovieDetail(id, controller.signal).then(normalizeMovie);
    details.then(movie => {
      if (!controller.signal.aborted) setSelectedRecord({ movie });
    }).catch(() => { if (!controller.signal.aborted) setToast("영화 상세를 불러오지 못했어요. 다시 검색해 주세요."); });
    return () => controller.abort();
  }, [checkingSession, isGuest]);
  const isRecordVisible = !!selectedRecord && (!user || !!fullState) && loginPrompt !== "record-link";
  const isDetailReady = isRecordVisible && (
    selectedRecord.movie.source !== "tmdb" || !!selectedRecord.movie.detailLoaded
  );
  useEffect(() => {
    if (isDetailReady) trackFeature("movie_detail_opened");
  }, [isDetailReady]);

  const catalog = useMovies(apiQuery, page, libraryMode === "tmdb" && view === "discover" && filter === "all", "korea");
  const lastTrackedQuery = useRef("");
  useEffect(() => {
    if (!apiQuery) lastTrackedQuery.current = "";
    if (view !== "discover" || filter !== "all" || page !== 1 || libraryMode !== "tmdb") return;
    if (catalog.result?.status !== "success" || query.trim() !== apiQuery) return;
    if (lastTrackedQuery.current === apiQuery) return;
    lastTrackedQuery.current = apiQuery;
    trackFeature("movie_search_completed");
  }, [apiQuery, catalog.result, filter, libraryMode, page, query, view]);

  const pickerCatalog = useMovies(pickerApiQuery, pickerPage, libraryMode === "tmdb" && picker);
  useEffect(() => {
    const timer = setTimeout(() => { setApiQuery(query.trim()); setPickerApiQuery(pickerQuery.trim()); }, 300);
    return () => clearTimeout(timer);
  }, [query, pickerQuery]);
  useEffect(() => () => detailRequest.current?.abort(), []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  function notify(message: string) { setToast(message); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 4500); }
  function navigate(next: View) {
    if (next !== readView()) window.location.hash = next;
    // The stylesheet applies smooth scrolling only when motion is enabled.
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  const liveMovies = useMemo(() => catalog.result?.status === "success" ? catalog.result.data.data.map(normalizeMovie) : [], [catalog.result]);
  const pickerMovies = useMemo(() => pickerCatalog.result?.status === "success" ? pickerCatalog.result.data.data.map(normalizeMovie) : [], [pickerCatalog.result]);
  useEffect(() => {
    if (view === "discover" && filter === "watchlist" && overview) void loadFullArchive?.();
  }, [view, filter, overview, loadFullArchive]);

  const canRenderWithoutFullArchive = view === "friends" || (view === "discover" && filter !== "watchlist" && !!overview);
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
  const watchedRatings = useMemo(() => new Map(overview?.watchedRatings ?? myLogs.map(log => [log.movieId, log.rating] as const)), [overview, myLogs]);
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
  const usesRemoteWatchedPage = !!overview && view === "discover" && filter === "watched" && (watchedPage !== 1 || !!searchTerm);
  const watchedMovies = useWatchedMoviesPage({
    userId: user?.id, page: watchedPage, query: searchTerm, revision: overview?.revision,
    enabled: usesRemoteWatchedPage,
  });
  const watchedResult = watchedMovies.result;
  const isWatchedPageLoading = usesRemoteWatchedPage && !watchedResult && !watchedMovies.error;

  useEffect(() => {
    const poster = firstWatchedPosterRef.current;
    if (!focusWatchedPage.current || !poster || isWatchedPageLoading) return;
    focusWatchedPage.current = false;
    poster.focus({ preventScroll: true });
    poster.scrollIntoView({ block: "start", behavior: "instant" });
  }, [watchedPage, watchedResult, isWatchedPageLoading]);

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
  if (!state) return <div className={styles.app}>
    <WorkspaceHeader user={user} profile={profile} socialSummary={socialSummary} accountLoading={(!state && !error) || profileLoading} view={view} navigate={navigate} saving={saving} onGuestLogin={prepareGuestTierLogin} />
    {error
      ? <main id="main" className={styles.loading}><p role="alert">{error}</p><button className={styles.blackButton} onClick={reload}>다시 불러오기</button></main>
      : <WorkspaceSkeleton view={view} />}
  </div>;
  const pickerFilms = libraryMode === "sample" ? sampleMovies.filter(m =>     (m.title + " " + m.originalTitle + " " + (m.director ?? "")).toLowerCase().includes(pickerQuery.toLowerCase())) : pickerMovies;
  const allMyLogs = state.logs.filter(l => l.userId === state.userId);
  const ratings = Array.from(watchedRatings.values()).filter(rating => rating !== null);
  const averageRating = ratings.length ? (ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1) : "—";
  const reviewCount = overview?.reviewCount ?? allMyLogs.filter(log => log.review.trim().length > 0).length;
  const myRecommendations = state.recommendations.filter(r => r.to.includes(state.userId));
  let resultCount = films.length;
  if (overview && filter === "watched") resultCount = watchedResult?.totalResults ?? (searchTerm ? 0 : watchedRatings.size);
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

  const isLiveCatalog = filter === "all" && libraryMode === "tmdb";
  const previousPageLayout = catalogPageLayout?.query === apiQuery ? catalogPageLayout : null;
  const catalogPagination = catalog.result?.status === "success" ? catalog.result.data.pagination : previousPageLayout;
  const isLoadingCatalog = isLiveCatalog && !catalog.result;
  let discoveryLoadingSlots = 0;
  if (isWatchedPageLoading) {
    discoveryLoadingSlots = WATCHED_MOVIES_PER_PAGE;
  } else if (isLoadingCatalog) {
    discoveryLoadingSlots = previousPageLayout?.slots || 12;
  }
  let discoveryCount = resultCount.toString().padStart(2, "0");
  if (isLiveCatalog && catalogPagination) discoveryCount = catalogPagination.totalResults.toLocaleString("ko-KR");
  if ((isLoadingCatalog && !catalogPagination) || (isWatchedPageLoading && searchTerm)) discoveryCount = "…";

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
    focusWatchedPage.current = false;
    setCatalogPageLayout(null);
    setQuery(value);
    setPage(1);
    setWatchedPage(1);
    setWatchlistPage(1);
  }
  function changeDiscoveryFilter(nextFilter: DiscoveryFilter) {
    if (nextFilter === filter) return;
    focusWatchedPage.current = false;
    setFilter(nextFilter);
    setWatchedPage(1);
    setWatchlistPage(1);
  }
  function changeWatchlistPage(nextPage: number) {
    scrollToCatalogOnPageChange.current = true;
    setWatchlistPage(nextPage);
  }
  function changeWatchedPage(nextPage: number) {
    focusWatchedPage.current = true;
    setWatchedPage(nextPage);
  }
  async function openMovie(movieOrId: Movie | string, entry?: FilmLog, isNewRecord = false, initialDate?: string) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    const movieId = typeof movieOrId === "string" ? movieOrId : movieOrId.id;
    let movie = typeof movieOrId === "string" ? movies.find(item => item.id === movieId) : movieOrId;
    let selectedEntry = entry ?? latestLogByMovieId.get(movieId);
    if (!fullState && loadFullArchive) {
      setIsOpeningRecord(true);
      const archive = await loadFullArchive();
      if (controller.signal.aborted) return;
      setIsOpeningRecord(false);
      if (!archive) return;
      const storedMovie = archive.catalog?.find(item => item.id === movieId);
      if (storedMovie?.detailLoaded || (storedMovie && !movie?.detailLoaded)) movie = storedMovie;
      selectedEntry = entry ?? getLatestLogsByMovie(archive.logs, archive.userId).find(log => log.movieId === movieId);
    }
    if (!movie || (typeof movieOrId === "string" && !selectedEntry)) {
      notify("이 영화의 관람 기록을 찾을 수 없어요.");
      return;
    }
    setSelectedRecord({ movie, entry: isNewRecord ? undefined : selectedEntry, date: initialDate });

    if (movie.source !== "tmdb" || movie.detailLoaded) return;
    try {
      const movieDetails = normalizeMovie(await fetchMovieDetail(movie.id, controller.signal));
      if (!controller.signal.aborted) {
        setSelectedRecord(selection => selection && { ...selection, movie: movieDetails });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setSelectedRecord(null);
      notify(error instanceof Error ? error.message : "영화 상세를 불러오지 못했어요.");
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
    const url = new URL(location.href);
    if (!url.searchParams.has("movie")) return;
    url.searchParams.delete("movie");
    url.searchParams.delete("action");
    history.replaceState(null, "", url);
  }
  async function toggleWatchlist(movie: Movie) {
    if (requireLogin() || saving || pendingBookmark) return;
    const shouldSave = !watchlistIds.has(movie.id);
    if (isViewingWatchlist && !shouldSave) setRetainedWatchlistMovies(watchlistMovies);
    setPendingBookmark({ movieId: movie.id, saved: shouldSave });
    try {
      const success = await saveWatchlist(movie, shouldSave);
      if (success) trackFeature(shouldSave ? "watchlist_added" : "watchlist_removed");
      if (success) notify(shouldSave ? "보고 싶은 영화에 담았어요." : `‘${movie.title}’${hasFinalConsonant(movie.title) ? "을" : "를"} 보고 싶은 영화에서 뺐어요.`);
    } finally {
      setPendingBookmark(null);
    }
  }
  const watchlistControls = {
    isSaved: (movieId: string) => pendingBookmark?.movieId === movieId ? pendingBookmark.saved : watchlistIds.has(movieId),
    isBusy: saving || !!pendingBookmark,
    onToggle: (movie: CatalogMovie) => toggleWatchlist(normalizeMovie(movie)),
  };
  function chooseFilm(date?: string) { if (requireLogin()) return; setPickerPage(1); setPickerDate(date); setPickerQuery(""); setPicker(true); }
  async function saveLog(log: FilmLog) {
    if (requireLogin()) return;
    const movie = selectedRecord?.movie.id === log.movieId ? selectedRecord.movie : movies.find(movie => movie.id === log.movieId);
    if (!movie) return;
    const success = await saveRecord(movie, log);
    if (!success) return;
    trackFeature("record_saved");
    closeRecord(); notify("기록을 저장했어요.");
  }
  async function downloadBackup() {
    if (requireLogin()) return;
    notify("사진을 포함한 기록 백업을 만들고 있어요.");
    try {
      const archive = fullState ?? await loadFullArchive?.();
      if (!archive) {
        notify("기록을 불러오지 못해 백업을 중단했어요.");
        return;
      }
      const { journalPhotoBackup } = await import("@/lib/journal-assets");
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
      notify("사진까지 포함한 기록 백업을 저장했어요.");
    } catch {
      notify("사진 백업을 읽지 못했어요. 이 브라우저의 저장 공간을 확인해 주세요.");
    }
  }
  function shiftMonth(offset: number) { const [year, m] = month.split("-").map(Number); const d = new Date(year, m - 1 + offset, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); }
  const sortedLogs = sortLogs(myLogs, "rating");
  const monthLogs = allMyLogs.filter(l => l.watchedOn.startsWith(month));
  const selectedDayLogs = allMyLogs.filter(l => l.watchedOn === selectedDay);
  const year = Number(month.slice(0, 4)); const monthNumber = Number(month.slice(5, 7));

  return <div className={styles.app} data-native-app={isNativeApp || undefined}>
    <WorkspaceHeader user={user} profile={profile} socialSummary={socialSummary} accountLoading={profileLoading} view={view} navigate={navigate} saving={saving} stats={fullState || overview ? { ratedMovies: ratings.length, reviews: reviewCount } : undefined} onRequestStats={loadDiscoveryOverview} onOpenMovie={movie => openMovie(movie)} onGuestLogin={prepareGuestTierLogin} />
    {isAnonymous && <p className={styles.guestNotice}>계정 연동 전에 앱을 지우면 기록을 잃을 수 있어요.</p>}
    {!user && (
      <p className={styles.guestNotice}>
        {!isNativeApp && "로그인 없이 둘러보세요. "}별점과 감상 기록은 로그인 후 남길 수 있어요.
        {!isNativeApp && <>{" "}<Link href="/" prefetch={false}>Moviemo 소개 ↗</Link></>}
      </p>
    )}
    {storageError && <p className={styles.storageWarning} role="alert">브라우저 저장소에 접근할 수 없어 새로고침 시 기록이 사라질 수 있어요.</p>}
    {error && <div className={styles.storageWarning} role="alert">{error} <button onClick={reload} disabled={saving}>최신 기록 불러오기</button></div>}
    {isOpeningRecord && (
      <Modal title="영화 기록" onClose={() => { detailRequest.current?.abort(); setIsOpeningRecord(false); }}>
        <ContentSkeleton variant="movie-detail" count={2} label="감상 기록을 불러오고 있어요" />
      </Modal>
    )}
    {saving && <p className="sr-only" role="status">기록을 저장하는 중입니다…</p>}
    <main id="main" className={styles.main}>
      <div className={styles.viewPane} data-dir={pane.dir} key={view}>
      {view === "discover" && <>
        <TasteHero key={state.userId} preview={overview?.hero} revision={overview?.revision} loadRemainingTopFilms={loadRemainingTopFilms} loadFullArchive={loadFullArchive} archiveError={error} isGuest={!user} movies={movies} logs={state.logs} user={state.userId}
          isSessionChecking={checkingSession} watchlist={watchlistControls} onSeeRecommendations={() => navigate("themes")} onRecord={() => chooseFilm()} onOpenMovie={movieId => openMovie(movieId)}
          onOpenRecommendedMovie={movie => openMovie(normalizeMovie(movie))} onDiary={() => navigate("diary")} />
        <div className={styles.archiveStrip}>
          <span className={styles.stripTitle}><span className={styles.liveDot} />{accountName}’s ARCHIVE</span>
          <span><strong>{watchedRatings.size.toString().padStart(2, "0")}</strong>기록한 영화</span>
          <span><strong>{averageRating}</strong>나의 평균 별점</span>
          <span><strong>{watchlistIds.size.toString().padStart(2, "0")}</strong>보고 싶은 영화</span>
          <button onClick={() => navigate("friends")}>
            <Users size={19} strokeWidth={1.9} aria-hidden="true" />
            {isAnonymous ? "공개 기록 보기" : <>친구의 추천 <b>{myRecommendations.length}</b></>}
            <ArrowRight size={17} />
          </button>
        </div>
        <section ref={discoverySectionRef} className={styles.discoverSection} aria-labelledby="discover-title">
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.eyebrow}>01 / FIND YOUR NEXT SCENE</span>
              <h2 id="discover-title">다음 장면을 골라볼까요?<span>({discoveryCount})</span></h2>
            </div>
            <label className={styles.search}>
              <Search size={18} />
              <input aria-label="영화 검색" placeholder={libraryMode === "tmdb" ? "영화 제목 검색" : "예시 영화 제목, 감독 검색"}
                maxLength={100} value={query} onChange={event => changeSearchQuery(event.target.value)} />
              {query && <button aria-label="검색 지우기" onClick={() => changeSearchQuery("")}>×</button>}
            </label>
          </div>
          {libraryMode === "sample" && <CatalogMode mode={libraryMode} onChange={changeLibrary} />}
          <div className={styles.filterBar}>
            <div className={styles.chips}>
              {discoveryFilters.map(({ id, label }) => (
                <button key={id} aria-pressed={filter === id} className={filter === id ? styles.selectedChip : ""} onClick={() => changeDiscoveryFilter(id)}>
                  {label}{id !== "all" && <i>{id === "watched" ? watchedRatings.size : watchlistIds.size}</i>}
                </button>
              ))}
            </div>
            {filter === "all" && libraryMode === "tmdb" && !query.trim() && !apiQuery && <span className={styles.catalogOrdering}>국내 공개작 · TMDB 인기순</span>}
          </div>
          <DiscoveryPageFrame
            enabled={isLiveCatalog || filter === "watchlist" || isWatchedPageLoading}
            listRef={catalogListRef}
            loadingSlots={discoveryLoadingSlots}
            feedback={isLiveCatalog && !isLoadingCatalog && (
              catalog.result?.status !== "success"
                ? <CatalogFeedback result={catalog.result} onRetry={catalog.retry} onDemo={() => changeLibrary("sample")} />
                : visibleFilms.length === 0 && <Empty title="찾는 영화가 없어요">다른 영화 제목으로 검색해 보세요.</Empty>
            )}
          >
            {visibleFilms.map((movie, index) => {
              const watchedRating = watchedRatings.get(movie.id);
              const saved = pendingBookmark?.movieId === movie.id ? pendingBookmark.saved : watchlistIds.has(movie.id);
              return (
                <article className={styles.movieCard} key={movie.id}>
                  <button className={styles.posterButton} ref={filter === "watched" && index === 0 ? firstWatchedPosterRef : undefined}
                    onClick={() => openMovie(movie)} aria-label={`${movie.title} 기록 열기`}>
                    <Image width={300} height={450} sizes="(max-width: 640px) 45vw, 240px" src={movie.poster} alt={`${movie.title} 포스터`} />
                    <span className={styles.posterNumber}>{String(firstFilmIndex + index + 1).padStart(2, "0")}</span>
                    <span className={styles.posterHover}>VIEW THE SCENE <ArrowUpRight size={19} /></span>
                    {watchedRating !== undefined && <span className={styles.watchedLabel}>기록함{watchedRating !== null && <b>★ {watchedRating.toFixed(1)}</b>}</span>}
                  </button>
                  <div className={styles.movieTitle}>
                    <button onClick={() => openMovie(movie)} title={movie.title}>{movie.title}</button>
                    <button className={styles.bookmark} aria-label={`${movie.title} ${saved ? "보고 싶은 영화에서 빼기" : "보고 싶은 영화에 저장"}`}
                      aria-pressed={saved} aria-disabled={saving || !!pendingBookmark} onClick={() => toggleWatchlist(movie)}>
                      <Bookmark size={17} fill={saved ? "currentColor" : "none"} />
                    </button>
                  </div>
                  <p>{movie.year ?? "개봉일 미정"}<span>·</span>{movie.director ?? movie.genres.join(" / ")}</p>
                </article>
              );
            })}
          </DiscoveryPageFrame>
          {usesRemoteWatchedPage && watchedMovies.error && <div role="alert">{watchedMovies.error} <button onClick={watchedMovies.retry}>다시 불러오기</button></div>}
          {!isLiveCatalog && !isWatchedPageLoading && !(usesRemoteWatchedPage && watchedMovies.error) &&
            films.length === 0 && (
            <Empty title="찾는 영화가 없어요">다른 영화 제목으로 검색해 보세요.</Empty>
          )}
          {filter === "watched" && <CatalogPagination label="내가 본 영화 페이지" totalPages={watchedPageCount} page={currentWatchedPage} onChange={changeWatchedPage} />}
          {filter === "watchlist" && <CatalogPagination label="보고 싶은 영화 페이지" totalPages={watchlistPageCount} page={watchlistPage} onChange={changeWatchlistPage} />}
          {isLiveCatalog && <CatalogPagination totalPages={catalogPagination?.totalPages ?? 0} page={page} onChange={changeCatalogPage} />}
        </section>
      </>}

      {view === "diary" && <section className={styles.pageSection}><div className={styles.pageHeading}><div><p className={styles.eyebrow}>02 / DAYS IN FILM</p><h1>달력에 남은 <em>장면들.</em></h1><p>본 날짜에 포스터를 붙이고, 그날의 감상을 꺼내보세요.</p></div><button className={styles.blackButton} onClick={() => chooseFilm()}><Plus size={17} />관람 기록</button></div><div className={styles.calendarHeading}><div className={styles.monthTitle}><strong>{monthNumber.toString().padStart(2, "0")}</strong><span>{year}<br />MY FILM DIARY</span></div><div className={styles.monthActions}><span>이번 달 {monthLogs.length}회 관람</span><button aria-label="이전 달" className={styles.iconButton} onClick={() => shiftMonth(-1)}><ChevronLeft size={20} /></button><button className={styles.outlineButton} onClick={() => setMonth(getTodayInSeoul().slice(0, 7))}>이번 달</button><button aria-label="다음 달" className={styles.iconButton} onClick={() => shiftMonth(1)}><ChevronRight size={20} /></button></div></div><FilmCalendar month={month} logs={state.logs} movies={movies} user={state.userId} covers={state.calendarCovers?.[state.userId]} onDay={setSelectedDay} />{monthLogs.length > 0 && <button type="button" className={styles.saveMonthButton} onClick={() => setIsMonthImageDialogOpen(true)}><ImageDown size={17} aria-hidden="true" />{monthNumber}월 달력 이미지로 저장</button>}<p className={styles.helper}>날짜를 눌러 기록을 보거나 대표 포스터를 선택하세요. 관람일이 없는 영화는 컬렉션에 보관돼요.</p></section>}

      {view === "collection" && <section className={styles.pageSection}>
        <div className={styles.pageHeading}>
          <div>
            <p className={styles.eyebrow}>03 / COLLECTED BY {accountName.toUpperCase()}</p>
            <h1>나의 영화 <em>컬렉션.</em></h1>
            <p>좋아하는 만큼, 나만의 순서로. {myLogs.length}편의 취향이 모였어요.</p>
          </div>
        </div>
        {isAnonymous
          ? <p className={styles.helper}>계정을 연동하면 리스트와 티어표도 만들 수 있어요.</p>
          : <div className={styles.collectionToolbar}>
            <Segmented
              label="컬렉션 보기"
              items={visibleCollectionTabs}
              value={collectionView}
              onChange={setSelectedCollectionView}
            />
          </div>}
        {collectionView === "lists" && <FilmLists key={state.userId} userId={state.userId} watchedMovies={watchedMoviesForLists} watchedLogs={myLogs} onOpen={movie => openMovie(movie)} />}
        {collectionView === "diary" && <FilmJournals key={state.userId} movies={movies} logs={sortedLogs} user={state.userId} />}
        {collectionView === "vhs" && <VhsArchive key={state.userId} movies={movies} logs={state.logs} user={state.userId} onOpen={openMovie} onRewatch={movie => openMovie(movie, undefined, true)} />}
        {collectionView === "tier" && <TopicTierLists key={state.userId} userId={state.userId} watchedMovies={watchedMoviesForLists} watchedLogs={myLogs} registerGuestLoginHandler={registerGuestTierLoginHandler} />}
        {myLogs.length === 0 && collectionView !== "diary" && collectionView !== "lists" && collectionView !== "tier" && <Empty headingLevel={2} title="아직 비어 있는 컬렉션">첫 영화에 별점을 남겨보세요.</Empty>}
      </section>}

      {view === "themes" && <section className={styles.pageSection}>
        <RecommendationPage key={state.userId} movies={movies} logs={myLogs} watchlist={watchlistControls} onOpenMovie={movie => openMovie(normalizeMovie(movie))} onRecord={() => chooseFilm()} />
      </section>}

      {view === "friends" && (memberId
        ? <FriendsTab key={memberId} userId={memberId} incomingRequests={socialSummary.incomingRequests} incomingGroupInvitations={socialSummary.incomingGroupInvitations} onOpenMovie={movie => openMovie(movie)} />
        : <PublicCommunity isAnonymous={isAnonymous} onMovie={movie => openMovie(movie)} />)}
      {view === "print" && <PrintRoom key={state.userId} movies={movies} logs={myLogs} user={accountName} notify={notify} />}
      </div>
    </main>
    <footer className={styles.footer}><div><strong>Moviemo</strong><p>COLLECT SCENES.<span className={styles.sentenceGap} /> KEEP YOUR POINT OF VIEW.</p></div><div><span>YOUR PERSONAL FILM ARCHIVE</span><small>This product uses the TMDB API but is not endorsed or certified by TMDB.</small><AnalyticsPreferences /></div><button className={styles.textButton} onClick={downloadBackup}>기록 백업 ↗</button></footer>
    {toast && <div className={styles.toast} role="status"><Check size={17} />{toast}</div>}
    {picker && <Modal title="어떤 영화를 봤나요?" onClose={() => setPicker(false)}>{libraryMode === "sample" && <CatalogMode mode={libraryMode} onChange={changeLibrary} />}<label className={styles.search}><Search size={18} /><input autoFocus aria-label="기록할 영화 검색" placeholder={libraryMode === "tmdb" ? "영화 제목 검색" : "예시 영화 제목 또는 감독"} maxLength={100} value={pickerQuery} onChange={e => { setPickerQuery(e.target.value); setPickerPage(1); }} /></label>{libraryMode === "tmdb" && <CatalogFeedback result={pickerCatalog.result} onRetry={pickerCatalog.retry} onDemo={() => changeLibrary("sample")} />}<div className={styles.pickerList}>{pickerFilms.map(m => <button key={m.id} onClick={() => { setPicker(false); openMovie(m, undefined, true, pickerDate); }}><Image width={300} height={450} sizes="(max-width: 640px) 45vw, 240px" src={m.poster} alt="" /><span><strong>{m.title}</strong><small>{m.year ?? "개봉일 미정"} · {m.director}</small></span><Plus size={19} /></button>)}</div>{libraryMode === "tmdb" && <CatalogPagination totalPages={pickerCatalog.result?.status === "success" ? pickerCatalog.result.data.pagination.totalPages : 0} page={pickerPage} onChange={setPickerPage} />}{pickerFilms.length === 0 && (libraryMode === "sample" || pickerCatalog.result?.status === "success") && <p className={styles.helper}>찾는 영화가 없어요. 다른 제목을 입력해 주세요.</p>}</Modal>}
    {isRecordVisible && (
      <RecordDialog
        key={`${selectedRecord.movie.id}-${selectedRecord.entry?.id ?? "new"}`}
        readOnly={!user}
        onLogin={requireLogin}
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
        entry={selectedRecord.entry}
        initialDate={selectedRecord.date}
        state={state}
        onSave={saveLog}
        onRecommend={() => navigate("friends")}
        onRewatch={() => setSelectedRecord({ movie: selectedRecord.movie, date: getTodayInSeoul() })}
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
    {loginPrompt && <Modal title="로그인하고 기록을 남겨보세요" onClose={() => setLoginPrompt(null)}><LoginForm onSuccess={() => setLoginPrompt(null)} /></Modal>}
    {isMonthImageDialogOpen && <MonthImageDialog summary={buildMonthSummary({ month, logs: allMyLogs, userId: state.userId, coverLogIds: state.calendarCovers?.[state.userId] })} movies={movies} userName={accountName} onClose={() => setIsMonthImageDialogOpen(false)} />}
    {selectedDay && <Modal title={`${Number(selectedDay.slice(5, 7))}월 ${Number(selectedDay.slice(8))}일의 장면`} onClose={() => setSelectedDay(null)}><DayRecords date={selectedDay} logs={state.logs} movies={movies} user={state.userId} covers={state.calendarCovers?.[state.userId]} onCover={logId => update(s => ({ ...s, calendarCovers: { ...s.calendarCovers, [s.userId]: { ...s.calendarCovers?.[s.userId], [selectedDay]: logId } } }))} onOpen={(movie, log) => { setSelectedDay(null); openMovie(movie, log); }} />{selectedDayLogs.length === 0 && <Empty title="아직 붙이지 않은 포스터">이날 본 영화가 있다면 기록해 보세요.</Empty>}<button className={`${styles.blackButton} ${styles.dayAction}`} disabled={selectedDay > getTodayInSeoul()} onClick={() => { chooseFilm(selectedDay); setSelectedDay(null); }}><Plus size={17} />{selectedDay > getTodayInSeoul() ? "관람 후에 기록할 수 있어요" : "이 날짜에 영화 기록"}</button></Modal>}
  </div>;
}
