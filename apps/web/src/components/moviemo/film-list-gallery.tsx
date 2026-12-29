"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from 'next/image';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ArchiveMovie } from '@/lib/archive-movies';
import {
  FILM_LIST_COVER_SIZE, FILM_LIST_POSTER_PAGE_SIZE,
  type FilmList, type FilmListItem, type FilmListPoster, type FilmListSummary,
} from "@/types/film-list";
import { fetchFilmListPosters, FilmListRequestError } from "@/lib/api/film-lists";
import { WindowedList } from './windowed-list';
import styles from './film-lists.module.css';

const POSTER_WIDTH=88, POSTER_GAP=8, POSTER_STEP=POSTER_WIDTH+POSTER_GAP;
function LoadingPoster({src,alt,compact=false}:{src:string;alt:string;compact?:boolean}) {
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  return <div className={styles.loadingPoster} aria-busy={state==='loading'}>
    {state==='loading'&&<div className={`${styles.skeleton} ${styles.imageSkeleton}`} aria-hidden="true"/>}
    <Image src={state==='error'?'/images/poster-placeholder.svg':src} alt={alt} width={compact?88:160} height={compact?132:240} sizes={compact?'88px':'(max-width:600px) 30vw, 140px'} data-ready={state!=='loading'} onLoad={()=>setState(previous=>previous==='error'?'error':'ready')} onError={()=>setState('error')}/>
  </div>;
}
function posterPageOffset(index: number) {
  return FILM_LIST_COVER_SIZE + Math.floor((index - FILM_LIST_COVER_SIZE) / FILM_LIST_POSTER_PAGE_SIZE) * FILM_LIST_POSTER_PAGE_SIZE;
}

export function ListCover({ list, userId, onRefresh }: {
  list: FilmListSummary; userId: string; onRefresh: () => void;
}) {
  const { t } = useI18n();
  const rail = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, width: 320 });
  const [pages, setPages] = useState<Map<number, FilmListPoster[]>>(() => new Map());
  const [failure, setFailure] = useState<{ offset: number; message: string; needsRefresh: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { id, title, itemCount, revision } = list;

  useLayoutEffect(() => {
    const node = rail.current;
    if (!node) return;
    const measure = () => setView({ left: node.scrollLeft, width: node.clientWidth });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [itemCount]);

  const firstVisible = Math.floor(view.left / POSTER_STEP);
  const visibleEnd = Math.min(itemCount, Math.ceil((view.left + view.width) / POSTER_STEP));
  const start = Math.max(0, firstVisible - 3);
  const end = Math.min(itemCount, visibleEnd + 3);
  let missingOffset: number | null = null;
  for (let index = Math.max(firstVisible, FILM_LIST_COVER_SIZE); index < visibleEnd; index += 1) {
    const offset = posterPageOffset(index);
    if (!pages.has(offset)) {
      missingOffset = offset;
      break;
    }
  }

  useEffect(() => {
    if (missingOffset === null) return;
    const controller = new AbortController();
    fetchFilmListPosters(userId, id, missingOffset, revision, controller.signal)
      .then(({ posters }) => {
        if (controller.signal.aborted) return;
        setPages(previous => new Map(previous).set(missingOffset, posters));
        setFailure(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setFailure({
          offset: missingOffset,
          message: error instanceof Error ? error.message : t("포스터를 불러오지 못했어요."),
          needsRefresh: error instanceof FilmListRequestError && [404, 409].includes(error.status),
        });
      });
    return () => controller.abort();
  }, [userId, id, revision, missingOffset, attempt, t]);

  if (!itemCount) return null;
  const totalWidth = itemCount * POSTER_STEP - POSTER_GAP;
  function scrollPosters(direction: number) {
    rail.current?.scrollBy({
      left: direction * Math.max(POSTER_STEP, view.width - POSTER_STEP),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  const visibleError = failure?.offset === missingOffset ? failure : null;

  return <div className={styles.cover}>
    <div ref={rail} className={styles.posterRail} role="region" aria-label={t("{title} 영화 미리보기", { title })} tabIndex={0}
      onScroll={event => setView({ left: event.currentTarget.scrollLeft, width: event.currentTarget.clientWidth })}
      onKeyDown={event => {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          scrollPosters(event.key === "ArrowRight" ? 1 : -1);
        }
      }}>
      <div className={styles.posterTrack} style={{ width: totalWidth }}>
        {Array.from({ length: Math.max(0, end - start) }, (_, slot) => {
          const index = start + slot;
          const offset = posterPageOffset(index);
          const poster = index < FILM_LIST_COVER_SIZE ? list.posters[index] : pages.get(offset)?.[index - offset];
          return <div key={index} className={styles.posterSlot} style={{ left: index * POSTER_STEP }}>
            {poster ? <LoadingPoster key={poster.id} src={poster.poster} alt={poster.title} compact />
              : <div className={`${styles.skeleton} ${styles.imageSkeleton}`} aria-hidden="true" />}
          </div>;
        })}
      </div>
    </div>
    {visibleError && <p className={styles.error} role="alert">
      {visibleError.message} <button type="button" onClick={() => {
        if (visibleError.needsRefresh) onRefresh();
        else setAttempt(value => value + 1);
      }}>{t("다시 불러오기")}</button>
    </p>}
    {totalWidth > view.width && <div className={styles.railControls}>
      <button type="button" aria-label={t("{title} 이전 포스터", { title })} disabled={view.left <= 1} onClick={() => scrollPosters(-1)}><ChevronLeft size={16}/></button>
      <button type="button" aria-label={t("{title} 다음 포스터", { title })} disabled={view.left + view.width >= totalWidth - 1} onClick={() => scrollPosters(1)}><ChevronRight size={16}/></button>
    </div>}
  </div>;
}

type FilmGridRow={id:string;items:FilmListItem[];start:number};
const gridRowKey=(row:FilmGridRow)=>row.id;

// 공유 페이지와 컬렉션은 같은 화면 너비에서도 갤러리의 실제 폭이 다르다.
function useFilmGalleryLayout() {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  useLayoutEffect(() => {
    const node = container.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const columns = Math.max(3, Math.min(8, Math.floor((width + 12) / 112)));
  const gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  return { container, width, columns, gridTemplateColumns };
}

export function ListFilmsSkeleton({ itemCount }: { itemCount?: number }) {
  const { t } = useI18n();
  const { container, columns, gridTemplateColumns } = useFilmGalleryLayout();
  const total = Math.min(itemCount ?? columns * 2, columns * 2);
  return (
    <div ref={container} className={styles.filmGallery} role="status" aria-label={t("리스트를 불러오는 중")} aria-busy="true">
      {Array.from({ length: Math.ceil(total / columns) }, (_, rowIndex) => (
        <div key={rowIndex} className={styles.filmGridRow} style={{ gridTemplateColumns }} aria-hidden="true">
          {Array.from({ length: Math.min(columns, total - rowIndex * columns) }, (_, index) => (
            <div key={index} className={styles.filmTile}>
              <div className={`${styles.filmPoster} ${styles.skeleton}`} />
              <h3 className={styles.skeleton} />
              <small className={styles.skeleton} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function ListFilms({list,onOpen}:{list:FilmList;onOpen?:(movie:ArchiveMovie)=>void}) {
  const { t } = useI18n();
  const { container, width, columns, gridTemplateColumns } = useFilmGalleryLayout();
  const rows=useMemo(()=>{
    const result:FilmGridRow[]=[];
    for(let i=0;i<list.items.length;i+=columns)result.push({id:`${columns}:${list.items[i].movie.id}`,items:list.items.slice(i,i+columns),start:i});
    return result;
  },[list.items,columns]);
  const render=useCallback((row:FilmGridRow)=><div className={styles.filmGridRow} style={{ gridTemplateColumns }}>{row.items.map((item,index)=>{
    const content=<><div className={styles.filmPoster}><LoadingPoster key={item.movie.poster} src={item.movie.poster} alt=""/><span>{row.start+index+1}</span></div><h3 title={item.movie.title}>{item.movie.title}</h3><small>{item.movie.year??t("개봉일 미정")}</small></>;
    return <article key={item.movie.id} className={styles.filmTile}>{onOpen?<button type="button" className={styles.filmTileButton} onClick={()=>onOpen(item.movie)}>{content}</button>:content}{item.note&&<p>{item.note}</p>}</article>;
  })}</div>,[gridTemplateColumns,onOpen, t]);
  return <div ref={container} className={styles.filmGallery}><WindowedList key={columns} items={rows} itemKey={gridRowKey} estimate={Math.max(0,(width-12*(columns-1))/columns)*1.5+76} renderItem={render} label={t("리스트에 담긴 모든 영화")}/></div>;
}
