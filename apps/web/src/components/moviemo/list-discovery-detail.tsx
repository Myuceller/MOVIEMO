"use client";

import { getListTitle } from "@/lib/list-title";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { Bookmark, Check } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { SlidingGroup } from "@/components/ui/sliding-group";
import { SafetyActions } from "@/components/social/safety-actions";
import { fetchDiscoveryList } from "@/lib/api/list-discovery";
import type { DiscoveryListDetail, DiscoveryListItem } from "@/types/list-discovery";
import { DiscoveryPlaceholder } from "./list-discovery-loading";
import { AwardCategories, UnlinkedWinners } from "./list-award-categories";
import { AwardCompetitionButton } from "./list-award-competition";
import { usePublicListMetadata } from "./use-public-list-metadata";
import { ListPages } from "./list-pages";
import {
  AwardName, ListLayoutToggle, ListMovieRating, ListPosterThumbnail, ListProgress,
  LoadError, SaveListButton, useListResource,
  type BrowserProps, type ListLayoutProps,
} from "./list-discovery-shared";
import styles from "./list-discovery.module.css";

const filters = [
  { id: "all", label: defineMessage("전체") },
  { id: "watched", label: defineMessage("본 영화") },
  { id: "unseen", label: defineMessage("안 본 영화") },
] as const;
type Filter = typeof filters[number]["id"];
type DetailProps = BrowserProps & ListLayoutProps & { listId: string };

interface MovieTileProps extends Pick<BrowserProps, "watchlist" | "watchedRatings" | "onOpen"> {
  item: DiscoveryListItem;
  isCurated: boolean;
  showPosters: boolean;
  listTitle: string;
  listId: string;
  competitionLabel?: "후보작" | "경쟁작";
}

function MovieTile({
  item, isCurated, watchlist, watchedRatings, onOpen, showPosters, listTitle, listId, competitionLabel,
}: MovieTileProps) {
  const { locale, t } = useI18n();
  const { movie, watched, rating, note, awardYear } = item;
  const title = isCurated && locale === "en" && movie.originalTitle ? movie.originalTitle : movie.title;
  const saved = watchlist.isSaved(movie.id);
  const watchLabel = saved ? t("보고 싶은 영화에서 빼기") : t("보고 싶은 영화에 담기");
  return (
    <article className={showPosters ? styles.tile : styles.row} data-list-movie={movie.id}>
      <a href={`/movies/${movie.id}`} className={styles.movie} onClick={event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onOpen(movie);
      }}>
        {showPosters ? (
          <span className={styles.artwork}>
            <Image src={movie.poster} alt="" width={230} height={345} loading="lazy" />
            {watched && <span className={styles.watched}><Check size={14} /> {t("관람")}</span>}
          </span>
        ) : (
          <>
            <span className={styles.rowYear}>
              {awardYear ?? movie.year ?? "—"}
              {awardYear && (
                <span><span className="sr-only">{t("수상 연도")} </span>{t("수상")}</span>
              )}
            </span>
            <ListPosterThumbnail poster={movie.poster} />
          </>
        )}
        <strong>
          {title}
          {!showPosters && awardYear && movie.year && movie.year !== awardYear && (
            <small>{t("{year}년 개봉", { year: movie.year })}</small>
          )}
        </strong>
        {showPosters && <span className={styles.year}>
          {movie.year}{awardYear && <span>{t("{year}년 수상", { year: awardYear })}</span>}
        </span>}
      </a>
      {item.competitionKey && item.awardYear && (
        <AwardCompetitionButton
          winner={item}
          listTitle={listTitle}
          listId={listId}
          label={competitionLabel}
          competitionKey={item.competitionKey}
          watchedRatings={watchedRatings}
          onOpen={onOpen}
        />
      )}
      {awardYear && !item.competitionKey && <span className={styles.winnerOnly}>{t("수상작만 확인")}</span>}
      {rating !== null && <ListMovieRating rating={rating} showLabel={showPosters} />}
      {!showPosters && watched && rating === null && (
        <span className={styles.seen}><Check size={18} /><span className="sr-only">{t("관람")}</span></span>
      )}
      {!watched && (
        <button className={styles.watch} aria-pressed={saved} disabled={watchlist.isBusy} title={watchLabel}
          aria-label={title + " " + watchLabel} onClick={() => watchlist.onToggle(movie)}>
          <Bookmark size={19} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      )}
      {note && <p>{note}</p>}
    </article>
  );
}

function getDecade(item: DiscoveryListItem) {
  const year = item.awardYear ?? item.movie.year;
  return year ? Math.floor(year / 10) * 10 : null;
}

function emptyFilterMessage(decade: number, filter: Filter) {
  if (decade) return defineMessage("이 연대에 조건과 일치하는 영화가 없어요.");
  if (filter === "unseen") return defineMessage("이 리스트의 영화를 모두 봤어요!");
  return defineMessage("아직 기록한 영화가 없어요.");
}

export function ListDetail(props: DetailProps) {
  const { listId, userId, watchedRatings } = props;
  const load = useCallback((signal: AbortSignal) => fetchDiscoveryList(userId, listId, signal), [userId, listId]);
  // 서버가 내려준 공개 목록에는 회원별 저장 여부나 별점이 없다.
  const initialList = !userId && props.initialList?.id === listId ? props.initialList : undefined;
  const { result: list, isPreviousRequest, ratingsChanged, error, refresh } =
    useListResource(load, !initialList, watchedRatings, initialList);
  usePublicListMetadata(!props.saved && list?.id === listId ? list : null);
  // 같은 시상식 안에서만 기존 화면을 유지한다. 다른 리스트의 회원 기록과 메모는 재사용하지 않는다.
  const sameAward = list?.award?.categories.some(category => category.id === listId);
  if (!list || (isPreviousRequest && !sameAward)) {
    return error ? <LoadError message={error} retry={refresh} /> : <DiscoveryPlaceholder />;
  }
  return (
    <DetailContent
      key={list.award?.primaryId ?? list.id}
      {...props}
      list={list}
      ratingsChanged={ratingsChanged}
      error={error}
      retry={refresh}
    />
  );
}

function DetailContent({
  userId, listId, saved, onOpen, onLogin, watchedRatings, watchlist, showPosters, onShowPosters,
  list, ratingsChanged, error, retry,
}: DetailProps & { list: DiscoveryListDetail; ratingsChanged: boolean; error: string; retry: () => void }) {
  const { t } = useI18n();
  const isSwitching = list.id !== listId;
  const [displayedId, setDisplayedId] = useState(list.id);
  const [filter, setFilter] = useState<Filter>("all");
  const [order, setOrder] = useState("list");
  const [decade, setDecade] = useState(0);
  const [page, setPage] = useState(1);
  const [blocked, setBlocked] = useState(false);

  if (displayedId !== list.id) {
    setDisplayedId(list.id);
    setPage(1);
    setDecade(0);
  }

  const { items, groups, decades, visible } = useMemo(() => {
    // 서버 응답을 기다리는 동안 방금 수정한 관람 기록을 먼저 반영한다.
    const source = list.items;
    const items = ratingsChanged ? source.map(item => ({
      ...item,
      watched: watchedRatings.has(item.movie.id),
      rating: watchedRatings.get(item.movie.id) ?? null,
    })) : source;
    const groups = {
      all: items,
      watched: items.filter(item => item.watched),
      unseen: items.filter(item => !item.watched),
    };
    const availableDecades = new Set(items.map(getDecade).filter(year => year !== null));
    const decades = Array.from(availableDecades).sort((a, b) => b - a);
    const visible = groups[filter].filter(item => !decade || getDecade(item) === decade);
    if (order === "year") visible.sort((a, b) => (b.movie.year ?? 0) - (a.movie.year ?? 0));
    if (order === "rating") visible.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
    return { items, groups, decades, visible };
  }, [list, ratingsChanged, watchedRatings, filter, decade, order]);

  if (blocked) return <p role="status">{t("작성자를 차단해 이 리스트를 숨겼어요.")}</p>;

  const isAward = list.kind === "award";
  const award = list.award;
  const title = getListTitle(list, t);
  const description = list.kind === "member" ? list.description : t(list.description);

  return (
    <section data-list-detail className={styles.detail} aria-busy={isSwitching && !error}>
      <div className={styles.heading}>
        <h1>{award ? <AwardName name={award.name} /> : title}</h1>
        <SaveListButton disabled={isSwitching || !!error} list={list} userId={userId} onLogin={onLogin} />
      </div>
      {award ? (
        <AwardCategories award={award} items={isSwitching ? undefined : items} listId={listId} saved={saved} />
      ) : (
        <div className={styles.byline}>
          <span>{list.kind === "member" ? list.ownerName : t(list.ownerName)} · {t("{count}편", { count: items.length })}</span>
          {list.ownerId && <SafetyActions viewerId={userId ?? undefined} label={t("{name} 회원", { name: list.ownerName })}
            target={{ targetType: "profile", targetUserId: list.ownerId }}
            onBlocked={() => setBlocked(true)} />}
        </div>
      )}
      {!award && description && <p className={styles.description}>{description}</p>}
      {error ? <LoadError message={error} retry={retry} /> : (
        <ListProgress watched={userId ? groups.watched.length : null} total={items.length} onLogin={onLogin} />
      )}
      {userId && (
        <div className={styles.toolbar}>
          <SlidingGroup label={t("리스트 관람 여부")} value={filter}>
            {filters.map(option => (
              <button key={option.id} aria-pressed={filter === option.id} onClick={() => {
                setFilter(option.id);
                setPage(1);
              }}>
                {t(option.label)} <span>{error ? "—" : groups[option.id].length}</span>
              </button>
            ))}
          </SlidingGroup>
        </div>
      )}
      <div className={styles.displayControls}>
        {decades.length > 1 && (
          <select aria-label={isAward ? t("수상 연대") : t("개봉 연대")} value={decade} disabled={isSwitching || !!error}
            onChange={event => {
              setDecade(Number(event.target.value));
              setPage(1);
            }}>
            <option value={0}>{t("전체 연대")}</option>
            {decades.map(year => <option key={year} value={year}>{t("{year}년대", { year })}</option>)}
          </select>
        )}
        <select aria-label={t("리스트 영화 정렬")} value={order} onChange={event => {
          setOrder(event.target.value);
          setPage(1);
        }}>
          <option value="list">{isAward ? t("최근 수상순") : t("리스트 순서")}</option>
          <option value="year">{t("최신 개봉순")}</option>
          {userId && <option value="rating">{t("내 별점순")}</option>}
        </select>
        <ListLayoutToggle showPosters={showPosters} onShowPosters={onShowPosters} />
      </div>
      <div className={styles.results} inert={isSwitching || !!error} hidden={!!error}>
        {award && description && <p className={styles.description}>{description}</p>}
        {list.unlinkedWinners && <UnlinkedWinners winners={list.unlinkedWinners} />}
        <ListPages items={visible} label={t("영화 목록")} unit="편" page={page} onPageChange={setPage}>
          {pageItems => (
            <div className={showPosters ? styles.movies : styles.rows}>
              {pageItems.map(item => (
                <MovieTile
                  key={item.movie.id}
                  item={item}
                  isCurated={list.kind !== "member"}
                  listTitle={title}
                  listId={list.id}
                  competitionLabel={award?.competitionLabel}
                  watchlist={watchlist}
                  watchedRatings={watchedRatings}
                  showPosters={showPosters}
                  onOpen={onOpen}
                />
              ))}
            </div>
          )}
        </ListPages>
        {!visible.length && <p className={styles.empty}>{t(emptyFilterMessage(decade, filter))}</p>}
      </div>
    </section>
  );
}
