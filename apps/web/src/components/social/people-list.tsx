"use client";

import { ChevronRight } from "lucide-react";
import { useI18n } from "@moviemo/i18n/client";
import { describeSharedCounts } from "@moviemo/domain/social-taste";
import { useRef, useState, type ReactNode } from "react";
import { UserAvatar } from "@/components/profile/user-avatar";
import { PeopleSkeletons } from "./people-skeletons";
import { useSocialResource } from "@/hooks/use-social-resource";
import { getActionScrollBehavior } from "@/lib/scroll-behavior";
import type { SocialList, SocialTab } from "@moviemo/types";
import { FriendshipActions } from "./friendship-actions";
import { Pagination } from "./social-cards";
import styles from "./friends-tab.module.css";

/** One paged list of people: friends, requests or search results. */
export function usePeoplePage(userId: string, tab: SocialTab, options: { query?: string; revision?: number } = {}) {
  const { query = "", revision = 0 } = options;
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const search = new URLSearchParams({ tab, q: query, page: String(page) }).toString();
  const list = useSocialResource<SocialList>(userId, search, JSON.stringify([revision, retryCount]));
  const retry = () => setRetryCount(count => count + 1);
  return { list, page, setPage, retry, tab };
}

export function PeopleList({ userId, people, loadingCount, emptyContent, onOpenProfile }: {
  userId: string;
  people: ReturnType<typeof usePeoplePage>;
  loadingCount?: number;
  emptyContent: ReactNode;
  onOpenProfile: (profileId: string) => void;
}) {
  const { t } = useI18n();
  const { list, page, setPage, retry } = people;
  const listTop = useRef<HTMLDivElement>(null);

  function changePage(nextPage: number) {
    setPage(nextPage);
    listTop.current?.focus({ preventScroll: true });
    listTop.current?.scrollIntoView({ block: "start", behavior: getActionScrollBehavior() });
  }

  function describePerson(person: SocialList["users"][number]) {
    if (people.tab === "discover" && person.friendship === "outgoing") return t("요청 보냄");
    return person.canViewCollection ? describeSharedCounts(person, t) : t("비공개 컬렉션");
  }

  return <div ref={listTop} className={styles.results} tabIndex={-1}>
    {list.error && <div className={styles.error} role="alert">{list.error} <button type="button" onClick={retry}>{t("다시 시도")}</button></div>}
    {list.loading && <PeopleSkeletons tab={people.tab} count={loadingCount} />}
    {list.data && <>
      <div className={styles.people}>
        {list.data.users.map(person => <article className={styles.person} key={person.id}>
          <button type="button" className={styles.identity} onClick={() => onOpenProfile(person.id)}>
            <UserAvatar userId={person.id} name={person.displayName} imageUrl={person.avatarUrl} titleId={person.equippedTitle} />
            <span>
              <strong>{person.displayName}</strong>
              <small aria-live="polite">{describePerson(person)}</small>
            </span>
            {people.tab === "friends" && <ChevronRight size={18} aria-hidden="true" />}
          </button>
          {people.tab !== "friends" && <FriendshipActions userId={userId} person={person} showSentStatus={false} />}
        </article>)}
      </div>
      {!list.data.users.length && <div className={styles.empty}>{emptyContent}</div>}
      <Pagination page={page} hasNext={list.data.hasNext} onChange={changePage} />
    </>}
  </div>;
}
