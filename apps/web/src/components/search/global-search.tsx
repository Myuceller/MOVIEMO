"use client";

import { SlidingGroup } from "@/components/ui/sliding-group";
import { defineMessage } from "@moviemo/i18n";
import { describeSharedCounts } from "@moviemo/domain/social-taste";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Film, Search, UserRound, X } from "lucide-react";
import { normalizeMovie, type ArchiveMovie } from "@/lib/archive-movies";
import type { PersonSearchResult, SearchCategory, SearchGroup, SearchResponse } from "@/types/search";
import { UserAvatar } from "@/components/profile/user-avatar";
import { AvatarPlaceholder, LoadingRegion, TextPlaceholder } from "@/components/social/social-placeholder";
import shimmer from "@/components/ui/content-skeleton.module.css";
import { PersonDialog } from "./person-dialog";
import styles from "./global-search.module.css";

const categories: { id: SearchCategory; label: string }[] = [
  { id: "all", label: defineMessage("전체") },
  { id: "movie", label: defineMessage("영화") },
  { id: "person", label: defineMessage("인물") },
  { id: "user", label: defineMessage("유저") },
];

const previewCount = 5;

export function GlobalSearch({ userId, onMovie, onUser }: { userId: string | null; onMovie: (movie: ArchiveMovie) => void; onUser: (id: string) => void }) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(true);
  const [selectedPerson, setSelectedPerson] = useState<PersonSearchResult | null>(null);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SearchCategory>("all");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<{ key: string; data?: SearchResponse; error?: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const id = useId();
  const key = JSON.stringify([userId, locale, query, category, page, retry]);
  const waiting = draft.trim() !== query;
  const current = !waiting && response?.key === key ? response : null;
  const loading = !!draft.trim() && !current;

  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(draft.trim()); setPage(1); }, 350);
    return () => window.clearTimeout(timer);
  }, [draft]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus({ preventScroll: true });
    function outside(event: PointerEvent) { if (!root.current?.contains(event.target as Node)) setOpen(false); }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (!open || !query || waiting) return;
    const controller = new AbortController();
    async function run() {
      const headers = new Headers();
      if (userId !== null) {
        const { getSupabaseClient } = await import("@/lib/supabase/client");
        const { data, error } = await getSupabaseClient().auth.getSession();
        if (error || !data.session || data.session.user.id !== userId) throw new Error(t("다시 로그인해 주세요."));
        headers.set("Authorization", `Bearer ${data.session.access_token}`);
      }
      const params = new URLSearchParams({ q: query, category, page: String(page) });
      if (locale === "en") params.set("language", locale);
      const res = await fetch(`/api/search?${params}`, { cache: "no-store", signal: controller.signal, headers });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error?.message ?? t("검색하지 못했어요. 다시 시도해 주세요."));
      if (!controller.signal.aborted) setResponse({ key, data: payload });
    }
    void run().catch(error => { if (!controller.signal.aborted) setResponse({ key, error: error instanceof Error ? error.message : t("검색하지 못했어요.") }); });
    return () => controller.abort();
  }, [open, userId, query, category, page, key, waiting, locale, t]);

  function close() { setOpen(false); trigger.current?.focus({ preventScroll: true }); }
  function submit(event: FormEvent) { event.preventDefault(); setQuery(draft.trim()); setPage(1); setRetry(value => value + 1); }
  function changeCategory(next: SearchCategory) { setCategory(next); setPage(1); results.current?.scrollTo({ top: 0 }); }
  function changePage(next: number) { setPage(next); results.current?.scrollTo({ top: 0 }); }
  const activeGroup = category === "movie" ? current?.data?.movies : category === "person" ? current?.data?.people : current?.data?.users;

  return <><div ref={root} className={styles.root} data-open={open} onKeyDown={event => { if (event.key === "Escape" && open) { event.preventDefault(); close(); } }} onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button
      ref={trigger}
      type="button"
      className={styles.trigger}
      aria-label={open ? t("검색 닫기") : t("통합 검색 열기")}
      aria-expanded={open}
      aria-controls={open ? id : undefined}
      onClick={() => open ? close() : setOpen(true)}
    >
      {open ? <X size={19} /> : <Search size={19} />}
    </button>
    {open && <div id={id} className={styles.panel}>
      <form className={styles.form} role="search" onSubmit={submit}>
        <Search size={17} aria-hidden="true" />
        <input
          ref={input}
          type="search"
          aria-label={t("영화,인물,유저 검색")}
          aria-controls={`${id}-results`}
          placeholder={t("영화,인물,유저 검색")}
          value={draft}
          maxLength={60}
          autoComplete="off"
          onChange={event => setDraft(event.target.value)}
        />
      </form>
      <SlidingGroup className={styles.tabs} label={t("검색 종류")} value={category}>
        {categories.map(item => (
          <button type="button" key={item.id} aria-pressed={category === item.id} onClick={() => changeCategory(item.id)}>
            {t(item.label)}
          </button>
        ))}
      </SlidingGroup>
      <div id={`${id}-results`} ref={results} className={styles.results} aria-busy={loading}>
        {!draft.trim() && <p className={styles.status}>{t("검색어를 입력해 주세요.")}</p>}
        {loading && <SearchResultsSkeleton category={category} />}
        {current?.error && (
          <p className={styles.status} role="alert">
            {current.error}
            <button type="button" onClick={() => setRetry(value => value + 1)}>{t("다시 시도")}</button>
          </p>
        )}
        {current?.data && <>
          {current.data.movies && <ResultGroup title={t("영화")} group={current.data.movies} all={category === "all"} onMore={() => changeCategory("movie")} retry={() => setRetry(value => value + 1)}>{(category === "all" ? current.data.movies.items.slice(0, previewCount) : current.data.movies.items).map(movie => <button type="button" className={styles.row} key={movie.id} onClick={() => { close(); onMovie(normalizeMovie(movie)); }}>{movie.poster ? <Image className={styles.poster} src={movie.poster} alt="" width={64} height={96} sizes="40px" /> : <span className={styles.placeholder}><Film size={19} /></span>}<span className={styles.text}><strong>{movie.title}</strong><small>{movie.year ?? t("개봉일 미정")}{movie.originalTitle !== movie.title ? ` · ${movie.originalTitle}` : ""}</small></span><ChevronRight size={16} className={styles.arrow} aria-hidden="true" /></button>)}</ResultGroup>}
          {current.data.people && <ResultGroup title={t("인물")} group={current.data.people} all={category === "all"} onMore={() => changeCategory("person")} retry={() => setRetry(value => value + 1)}>{(category === "all" ? current.data.people.items.slice(0, previewCount) : current.data.people.items).map(person => <button type="button" className={styles.row} key={person.id} onClick={() => { close(); setSelectedPerson(person); }}>{person.photo ? <Image className={styles.photo} src={person.photo} alt="" width={80} height={80} sizes="40px" /> : <span className={`${styles.placeholder} ${styles.photo}`}><UserRound size={20} /></span>}<span className={styles.text}><strong>{person.name}</strong><small>{person.department}{person.originalName !== person.name ? ` · ${person.originalName}` : ""}</small><small>{person.knownFor.join(" · ")}</small></span><ChevronRight size={16} className={styles.arrow} aria-hidden="true" /></button>)}</ResultGroup>}
          {current.data.users && (
            <ResultGroup
              title={t("유저")}
              group={current.data.users}
              all={category === "all"}
              onMore={() => changeCategory("user")}
              retry={() => setRetry(value => value + 1)}
            >
              {(category === "all" ? current.data.users.items.slice(0, previewCount) : current.data.users.items).map(person => (
                <button
                  type="button"
                  className={styles.row}
                  key={person.id}
                  onClick={() => {
                    close();
                    onUser(person.id);
                  }}
                >
                  <UserAvatar userId={person.id} name={person.displayName} imageUrl={person.avatarUrl} titleId={person.equippedTitle} />
                  <span className={styles.text}>
                    <strong>{person.displayName}</strong>
                    <small>{person.canViewCollection ? describeSharedCounts(person, t) : t("비공개 컬렉션")}</small>
                  </span>
                  <ChevronRight size={16} className={styles.arrow} aria-hidden="true" />
                </button>
              ))}
            </ResultGroup>
          )}
          {category !== "all" && activeGroup && !activeGroup.error && (page > 1 || activeGroup.hasNext) && <nav className={styles.pagination} aria-label={t("검색 결과 페이지")}><button type="button" aria-label={t("이전 검색 결과")} disabled={page === 1} onClick={() => changePage(page - 1)}><ChevronLeft size={18} /></button><span>{t("{page} 페이지", { page })}</span><button type="button" aria-label={t("다음 검색 결과")} disabled={!activeGroup.hasNext} onClick={() => changePage(page + 1)}><ChevronRight size={18} /></button></nav>}
        </>}
      </div>
    </div>}
  </div>
    {selectedPerson && <PersonDialog key={selectedPerson.id} person={selectedPerson} onClose={() => setSelectedPerson(null)} onMovie={onMovie} />}
  </>;
}

interface ResultHeadingProps {
  title: string;
  all: boolean;
  total?: number | null;
  onMore?: () => void;
}

function ResultHeading({ title, all, total, onMore }: ResultHeadingProps) {
  const { locale, t } = useI18n();
  return (
    <div className={styles.groupHeading} data-preview={all}>
      <h2>{title}{total != null && <span>{total.toLocaleString(locale)}</span>}</h2>
      {onMore && (
        <button type="button" onClick={onMore}>{t("더 보기")} <ChevronRight size={13} /></button>
      )}
    </div>
  );
}

function SearchResultsSkeleton({ category }: { category: SearchCategory }) {
  const { t } = useI18n();
  const all = category === "all";
  const groups = categories.filter(item => item.id !== "all" && (all || item.id === category));
  return (
    <LoadingRegion label={t("검색 중")}>
      {groups.map(({ id, label }) => (
        <section className={styles.group} key={id}>
          <ResultHeading title={t(label)} all={all} />
          {Array.from({ length: all ? previewCount : 10 }, (_, index) => (
            <div key={index} className={styles.row}>
              {id === "user" ? <AvatarPlaceholder /> : (
                <span className={id === "movie" ? styles.poster : styles.photo}>
                  <span className={shimmer.block} />
                </span>
              )}
              <span className={styles.text}>
                <strong><TextPlaceholder width="55%" /></strong>
                <small><TextPlaceholder width="38%" /></small>
                {id === "person" && <small><TextPlaceholder width="75%" /></small>}
              </span>
              <span className={styles.arrow} />
            </div>
          ))}
        </section>
      ))}
    </LoadingRegion>
  );
}

interface ResultGroupProps<T> {
  title: string;
  group: SearchGroup<T>;
  all: boolean;
  children: ReactNode;
  onMore: () => void;
  retry: () => void;
}

function ResultGroup<T>({ title, group, all, children, onMore, retry }: ResultGroupProps<T>) {
  const { t } = useI18n();
  const showMore = all && (group.items.length > previewCount || group.hasNext);
  return (
    <section className={styles.group} aria-label={t("{title} 검색 결과", { title })}>
      <ResultHeading title={title} all={all} total={group.total} onMore={showMore ? onMore : undefined} />
      {group.error && (
        <p className={styles.status} role="alert">
          {group.error}<button type="button" onClick={retry}>{t("다시 시도")}</button>
        </p>
      )}
      {!group.error && (group.items.length ? children : <p className={styles.status}>{t("검색 결과가 없어요.")}</p>)}
    </section>
  );
}
