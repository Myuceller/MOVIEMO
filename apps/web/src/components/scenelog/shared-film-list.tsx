'use client';
import Link from 'next/link';
import { loginHref } from '@/lib/supabase/auth-return-path';
import { useEffect, useState } from 'react';
import { useSupabaseUser } from '@/hooks/use-supabase-user';
import { requestLists } from '@/lib/api/film-lists';
import { listVisibilityLabels, type FilmList } from '@/types/film-list';
import { ListFilms } from './film-list-gallery';
import { ListLoading } from './list-loading';
import styles from './film-lists.module.css';
export function SharedFilmList({id}:{id:string}) {
  const {user,loading}=useSupabaseUser();
  const [result,setResult]=useState<{key:string;list?:FilmList;error?:string}|null>(null),[retry,setRetry]=useState(0);
  const key=`${id}:${user?.id??'guest'}:${retry}`;
  useEffect(()=>{if(loading)return;const c=new AbortController();requestLists<FilmList>(user?.id??null,`/${encodeURIComponent(id)}`,undefined,c.signal).then(list=>{if(!c.signal.aborted)setResult({key,list});}).catch(e=>{if(!c.signal.aborted)setResult({key,error:e.message});});return()=>c.abort();},[id,user?.id,loading,key]);
  const current=result?.key===key?result:null;
  return <main id="main" className={`${styles.root} ${styles.shared}`}><Link href="/">SCENELOG · 홈으로</Link>{!current?<ListLoading detail/>:current.error?<><p role="alert">{current.error}</p><button onClick={()=>setRetry(v=>v+1)}>다시 확인</button>{!user&&<p><Link href={loginHref(`/lists/${encodeURIComponent(id)}`)}>로그인하고 이 리스트 다시 보기</Link></p>}</>:current.list&&<><div className={styles.heading}><h1>{current.list.title}</h1><span className={styles.badge}>{listVisibilityLabels[current.list.visibility]}</span></div>{current.list.description&&<p className={styles.description}>{current.list.description}</p>}<p className={styles.muted}>{current.list.ownerName} · {current.list.items.length}편</p><ListFilms list={current.list}/>{!current.list.items.length&&<p>아직 담긴 영화가 없어요.</p>}</>}</main>;
}
