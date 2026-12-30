"use client";

import type { Translator } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { Bookmark, ChartPie, Check, ChevronRight, LayoutGrid, List, Star } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SlidingGroup } from "@/components/ui/sliding-group";
import { useLoginAction } from "@/hooks/use-login-action";
import type { LoginAction } from "@/lib/login-action";
import { setListSaved } from "@/lib/api/list-discovery";
import { getWatchedPercent } from "@/lib/list-pagination";
import { SOCIAL_UPDATED } from "@/lib/api/social";
import type { DiscoveryList, DiscoveryListDetail, DiscoveryOverview } from "@/types/list-discovery";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { Movie } from "@/types/movie";
import styles from "./list-discovery.module.css";

export interface BrowserProps {
  userId: string | null;
  saved: boolean;
  listId: string | null;
  onLogin: (action: LoginAction) => void;
  onOpen: (movie: ArchiveMovie) => void;
  watchedRatings: ReadonlyMap<string, number | null>;
  watchlist: {
    isSaved: (movieId: string) => boolean;
    isBusy: boolean;
    onToggle: (movie: Movie) => void;
  };
}

export type AccountProps = Pick<BrowserProps, "userId" | "onLogin">;
const bookmarkEvent = "moviemo:list-bookmarks-changed";

export function getListTitle(list: DiscoveryList, t: Translator) {
  if (list.kind === "member") return list.title;
  if (list.award && list.id !== list.award.primaryId) {
    const category = list.award.categories.find(item => item.id === list.id);
    if (category) return t(list.award.name) + " " + t(category.label);
  }
  return t(list.title);
}

export function AwardName({ name }: { name: string }) {
  const { t, locale } = useI18n();
  if (locale === "en") return t(name);
  const suffix = name.endsWith("판타스틱영화제") ? "판타스틱영화제" : "영화제";
  if (!name.endsWith(suffix)) return name;
  return <>{name.slice(0, -suffix.length)}<wbr />{suffix}</>;
}

export function ListPosterThumbnail({ poster }: { poster: string }) {
  const [failedPoster, setFailedPoster] = useState<string | null>(null);
  const thumbnail = poster.replace("https://image.tmdb.org/t/p/w500/", "https://image.tmdb.org/t/p/w92/");
  const source = failedPoster === poster ? "/images/poster-placeholder.svg" : thumbnail;
  return <Image src={source} alt="" width={64} height={96} loading="lazy" onError={() => setFailedPoster(poster)} />;
}

export function ListMovieRating({ rating, showLabel = false }: {
  rating: number;
  showLabel?: boolean;
}) {
  const { t } = useI18n();
  const label = t("내 별점");
  return (
    <span className={styles.rating} title={label}>
      <Star size={14} fill="currentColor" aria-hidden="true" />
      <span className={showLabel ? undefined : "sr-only"}>{label}</span>
      {rating.toFixed(1)}
    </span>
  );
}

export interface ListLayoutProps {
  showPosters: boolean;
  onShowPosters: (show: boolean) => void;
}

export function ListLayoutToggle({ showPosters, onShowPosters }: ListLayoutProps) {
  const { t } = useI18n();
  return (
    <SlidingGroup className={styles.layoutToggle} label={t("리스트 보기 방식")} value={showPosters ? "posters" : "list"}>
      <button type="button" aria-label={t("목록 보기")} title={t("목록 보기")} aria-pressed={!showPosters}
        onClick={() => onShowPosters(false)}>
        <List size={18} aria-hidden="true" />
      </button>
      <button type="button" aria-label={t("포스터 보기")} title={t("포스터 보기")} aria-pressed={showPosters}
        onClick={() => onShowPosters(true)}>
        <LayoutGrid size={17} aria-hidden="true" />
      </button>
    </SlidingGroup>
  );
}

export function useListResource<T extends DiscoveryListDetail | DiscoveryOverview | { lists: DiscoveryList[] }>(
  load: (signal: AbortSignal, options: { refresh: boolean }) => Promise<T>,
  enabled = true,
  watchedRatings?: BrowserProps["watchedRatings"],
) {
  const { t } = useI18n();
  const [response, setResponse] = useState<{ data: T; ratings: typeof watchedRatings; source: typeof load } | null>(null);
  const [failure, setFailure] = useState<{ source: typeof load; message: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => {
    setFailure(null);
    setRevision(value => value + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    load(controller.signal, { refresh: revision > 0 }).then(value => {
      if (controller.signal.aborted) return;
      setResponse({ data: value, ratings: watchedRatings, source: load });
      setFailure(null);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      // 공개 시상식은 다른 부문으로 이동하거나 재시도할 수 있도록 메뉴를 유지한다.
      setResponse(previous => previous && "award" in previous.data && previous.data.award ? previous : null);
      setFailure({ source: load, message: error instanceof Error ? error.message : t("리스트를 불러오지 못했어요.") });
    });
    return () => controller.abort();
  }, [enabled, load, revision, watchedRatings, t]);

  useEffect(() => {
    if (!enabled) return;
    function recheckAccess() {
      if (document.visibilityState !== "visible") return;
      // 탭을 떠난 동안 소개가 취소됐다면 재확인 전에도 회원의 메모를 노출하지 않는다.
      setResponse(previous => {
        const list = previous?.data;
        return list && "kind" in list && list.kind === "member" ? null : previous;
      });
      refresh();
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) recheckAccess();
    }
    document.addEventListener("visibilitychange", recheckAccess);
    window.addEventListener("focus", recheckAccess);
    window.addEventListener("pageshow", restore);
    window.addEventListener(bookmarkEvent, refresh);
    window.addEventListener(SOCIAL_UPDATED, recheckAccess);
    return () => {
      document.removeEventListener("visibilitychange", recheckAccess);
      window.removeEventListener("focus", recheckAccess);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener(bookmarkEvent, refresh);
      window.removeEventListener(SOCIAL_UPDATED, recheckAccess);
    };
  }, [enabled, refresh]);
  return {
    result: response?.data ?? null,
    isPreviousRequest: response?.source !== load,
    ratingsChanged: response?.ratings !== watchedRatings,
    refresh,
    error: failure?.source === load ? failure.message : "",
  };
}

export function SaveListButton({ list, userId, onLogin, disabled }: AccountProps & { list: DiscoveryList; disabled?: boolean }) {
  const { locale, t } = useI18n();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ listId: string; message: string } | null>(null);
  const label = list.saved ? t("리스트 저장 해제") : t("리스트 저장");

  function toggleSave() {
    if (!userId) {
      onLogin({ kind: "save-list", listId: list.id, title: getListTitle(list, t) });
      return;
    }
    void changeSaved(!list.saved);
  }

  async function changeSaved(saved: boolean) {
    if (!userId || pending || disabled) return;
    setPending(true);
    setFailure(null);
    try {
      await setListSaved(userId, list.id, saved);
      window.dispatchEvent(new Event(bookmarkEvent));
    } catch (error) {
      setFailure({
        listId: list.id,
        message: error instanceof Error ? error.message : t("저장 상태를 변경하지 못했어요."),
      });
    } finally {
      setPending(false);
    }
  }

  useLoginAction(disabled ? null : userId, "save-list", action => {
    if (action.listId === list.id && !list.saved) void changeSaved(true);
  });

  return (
    <div className={styles.save}>
      <button type="button" onClick={toggleSave} aria-label={label}
        aria-pressed={list.saved} disabled={pending || disabled} title={label}>
        <Bookmark size={18} fill={list.saved ? "currentColor" : "none"} aria-hidden="true" />
        {list.saved && t("저장됨")}
        {!list.saved && locale === "en" && t("리스트 저장")}
        {!list.saved && locale === "ko" && (
          <span><span className={styles.savePrefix}>{t("리스트")} </span>{t("저장")}</span>
        )}
      </button>
      {failure?.listId === list.id && <span role="alert">{failure.message}</span>}
    </div>
  );
}

interface ListProgressProps {
  watched: number | null;
  total: number;
  onLogin?: (action: LoginAction) => void;
}

export function ListProgress({ watched, total, onLogin }: ListProgressProps) {
  const { t } = useI18n();
  if (watched === null && onLogin) {
    return (
      <button type="button" className={styles.loginProgress} onClick={() => onLogin({ kind: "progress" })}>
        <ChartPie size={18} aria-hidden="true" />
        {t("로그인하고 관람률 보기")}<ChevronRight size={17} aria-hidden="true" />
      </button>
    );
  }
  if (watched === null) {
    return (
      <div className={styles.progress}>
        <span>{t("전체 {count}편", { count: total })}</span>
        <span aria-hidden="true">—%</span>
        <span className={styles.emptyTrack} aria-hidden="true" />
      </div>
    );
  }

  const percentage = getWatchedPercent(watched, total);
  return (
    <div className={styles.progress}>
      <span><strong>{watched}</strong> / {t("{count}편 관람", { count: total })}</span>
      <b>{percentage === 100 && <Check size={14} aria-hidden="true" />}{percentage}%</b>
      <progress aria-label={t("관람 진행률")} aria-valuetext={t("{total}편 중 {watched}편 관람, {percentage}%", { total, watched, percentage })}
        max={total || 1} value={watched} />
    </div>
  );
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  const { t } = useI18n();
  return <div role="alert" className={styles.empty}>{message} <button onClick={retry}>{t("다시 불러오기")}</button></div>;
}
