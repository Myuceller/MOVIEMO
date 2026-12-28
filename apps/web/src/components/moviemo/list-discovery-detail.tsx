"use client";

import Image from "next/image";
import { Bookmark, Check, Star } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { SafetyActions } from "@/components/social/safety-actions";
import { fetchDiscoveryList } from "@/lib/api/list-discovery";
import type { DiscoveryListItem } from "@/types/list-discovery";
import { DiscoveryPlaceholder } from "./list-discovery-loading";
import { AwardCategories, UnlinkedWinners } from "./list-award-categories";
import { AwardCompetitionButton } from "./list-award-competition";
import { ListPages } from "./list-pages";
import {
  AwardName, ListLayoutToggle, ListPosterThumbnail, ListProgress, LoadError, SaveListButton, useListResource,
  type BrowserProps, type ListLayoutProps,
} from "./list-discovery-shared";
import styles from "./list-discovery.module.css";

const filters = [
  { id: "all", label: "전체" },
  { id: "watched", label: "본 영화" },
  { id: "unseen", label: "안 본 영화" },
] as const;
type Filter = typeof filters[number]["id"];
type DetailProps = BrowserProps & ListLayoutProps & { listId: string };

interface MovieTileProps extends Pick<BrowserProps, "watchlist" | "onOpen"> {
  item: DiscoveryListItem;
  showPosters: boolean;
  listTitle: string;
  listId: string;
  competitionLabel?: "후보작" | "경쟁작";
}

function MovieTile({
  item, watchlist, onOpen, showPosters, listTitle, listId, competitionLabel,
}: MovieTileProps) {
  const { movie, watched, rating, note, awardYear } = item;
  const saved = watchlist.isSaved(movie.id);
  const watchLabel = saved ? "보고 싶은 영화에서 빼기" : "보고 싶은 영화에 담기";
  return (
    <article className={showPosters ? styles.tile : styles.row} data-list-movie={movie.id}>
      <button type="button" className={styles.movie} onClick={() => onOpen(movie)}>
        {showPosters ? (
          <span className={styles.artwork}>
            <Image src={movie.poster} alt="" width={230} height={345} loading="lazy" />
            {watched && <span className={styles.watched}><Check size={14} /> 관람</span>}
          </span>
        ) : (
          <>
            <span className={styles.rowYear}>
              {awardYear ?? movie.year ?? "—"}
              {awardYear && (
                <span><span className="sr-only">년 </span>수상</span>
              )}
            </span>
            <ListPosterThumbnail poster={movie.poster} />
          </>
        )}
        <strong>
          {movie.title}
          {!showPosters && awardYear && movie.year && movie.year !== awardYear && (
            <small>{movie.year}년 개봉</small>
          )}
        </strong>
        {showPosters && <span className={styles.year}>
          {movie.year}{awardYear && <span>{awardYear}년 수상</span>}
        </span>}
      </button>
      {item.competitionKey && item.awardYear && (
        <AwardCompetitionButton
          winner={item}
          listTitle={listTitle}
          listId={listId}
          label={competitionLabel}
          competitionKey={item.competitionKey}
          onOpen={onOpen}
        />
      )}
      {awardYear && !item.competitionKey && <span className={styles.winnerOnly}>수상작만 확인</span>}
      {rating !== null && (
        <span className={styles.rating}>
          <Star size={14} fill="currentColor" /><span className={showPosters ? undefined : "sr-only"}>내 별점</span>{rating.toFixed(1)}
        </span>
      )}
      {!showPosters && watched && rating === null && (
        <span className={styles.seen}><Check size={18} /><span className="sr-only">관람</span></span>
      )}
      {!watched && (
        <button className={styles.watch} aria-pressed={saved} disabled={watchlist.isBusy} title={watchLabel}
          aria-label={movie.title + " " + watchLabel} onClick={() => watchlist.onToggle(movie)}>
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
  if (decade) return "이 연대에 조건과 일치하는 영화가 없어요.";
  if (filter === "unseen") return "이 리스트의 영화를 모두 봤어요!";
  return "아직 기록한 영화가 없어요.";
}

export function ListDetail({
  userId, listId, saved, onOpen, onLogin, watchedRatings, watchlist, showPosters, onShowPosters,
}: DetailProps) {
  const load = useCallback((signal: AbortSignal) => fetchDiscoveryList(userId, listId, signal), [userId, listId]);
  const { result: list, ratingsChanged, error, refresh } = useListResource(load, true, watchedRatings);
  const [filter, setFilter] = useState<Filter>("all");
  const [order, setOrder] = useState("list");
  const [decade, setDecade] = useState(0);
  const [page, setPage] = useState(1);
  const [blocked, setBlocked] = useState(false);

  const { items, groups, decades, visible } = useMemo(() => {
    // 서버 응답을 기다리는 동안 방금 수정한 관람 기록을 먼저 반영한다.
    const source = list?.items ?? [];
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

  if (blocked) return <p role="status">작성자를 차단해 이 리스트를 숨겼어요.</p>;
  if (error) return <LoadError message={error} retry={refresh} />;
  if (!list) return <DiscoveryPlaceholder />;

  const isAward = list.kind === "award";
  const award = list.award;

  return (
    <section data-list-detail className={styles.detail}>
      <div className={styles.heading}>
        <h1>{award ? <AwardName name={award.name} /> : list.title}</h1>
        <SaveListButton list={list} userId={userId} onLogin={onLogin} />
      </div>
      {award ? (
        <AwardCategories award={award} items={items} listId={listId} saved={saved} />
      ) : (
        <div className={styles.byline}>
          <span>{list.ownerName} · {items.length}편</span>
          {list.ownerId && <SafetyActions viewerId={userId ?? undefined} label={list.ownerName + " 회원"}
            target={{ targetType: "profile", targetUserId: list.ownerId }}
            onBlocked={() => setBlocked(true)} />}
        </div>
      )}
      {list.description && <p className={styles.description}>{list.description}</p>}
      {list.unlinkedWinners && <UnlinkedWinners winners={list.unlinkedWinners} />}
      <ListProgress watched={userId ? groups.watched.length : null} total={items.length} onLogin={onLogin} />
      {userId && (
        <div className={styles.toolbar}>
          <div role="group" aria-label="리스트 관람 여부">
            {filters.map(option => (
              <button key={option.id} aria-pressed={filter === option.id} onClick={() => {
                setFilter(option.id);
                setPage(1);
              }}>
                {option.label} <span>{groups[option.id].length}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={styles.displayControls}>
        {decades.length > 1 && (
          <select aria-label={isAward ? "수상 연대" : "개봉 연대"} value={decade}
            onChange={event => {
              setDecade(Number(event.target.value));
              setPage(1);
            }}>
            <option value={0}>전체 연대</option>
            {decades.map(year => <option key={year} value={year}>{year}년대</option>)}
          </select>
        )}
        <select aria-label="리스트 영화 정렬" value={order} onChange={event => {
          setOrder(event.target.value);
          setPage(1);
        }}>
          <option value="list">{isAward ? "최근 수상순" : "리스트 순서"}</option>
          <option value="year">최신 개봉순</option>
          {userId && <option value="rating">내 별점순</option>}
        </select>
        <ListLayoutToggle showPosters={showPosters} onShowPosters={onShowPosters} />
      </div>
      <ListPages items={visible} label="영화 목록" unit="편" page={page} onPageChange={setPage}>
        {pageItems => (
          <div className={showPosters ? styles.movies : styles.rows}>
            {pageItems.map(item => (
              <MovieTile
                key={item.movie.id}
                item={item}
                listTitle={list.title}
                listId={list.id}
                competitionLabel={award?.competitionLabel}
                watchlist={watchlist}
                showPosters={showPosters}
                onOpen={onOpen}
              />
            ))}
          </div>
        )}
      </ListPages>
      {!visible.length && <p className={styles.empty}>{emptyFilterMessage(decade, filter)}</p>}
    </section>
  );
}
