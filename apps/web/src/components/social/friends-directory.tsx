"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { ChevronRight, Search } from "lucide-react";
import { FriendsListSkeleton } from "./people-skeletons";
import { PeopleList, usePeoplePage } from "./people-list";
import { VisibilityLine } from "./visibility-line";
import styles from "./friends-tab.module.css";

type ProfileOpener = (profileId: string) => void;
type DirectoryOrder = "waiting" | "ready" | "summary-last" | "requests-last";
const INITIAL_DIRECTORY_WAIT_MS = 3_000;
const PEOPLE_PER_PAGE = 10;

/** The "친구" page: search, then incoming requests, friends and sent requests. */
export function FriendsDirectory({
  userId,
  incomingRequests,
  isSummaryPending,
  invitationNotice,
  onOpenProfile,
}: {
  userId: string;
  incomingRequests: number;
  isSummaryPending: boolean;
  invitationNotice: ReactNode;
  onOpenProfile: ProfileOpener;
}) {
  const { t } = useI18n();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const incomingListRef = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState({ query: "", attempt: 0 });
  const [order, setOrder] = useState<DirectoryOrder>("waiting");

  // Once friends are visible, append any late sections below them for this visit.
  const revealAvailableLists = useEffectEvent(() => {
    if (isSummaryPending) setOrder("summary-last");
    else if (incomingListRef.current?.ariaBusy === "true") setOrder("requests-last");
    else setOrder("ready");
  });
  useEffect(() => {
    if (order !== "waiting") return;
    const deadline = window.setTimeout(() => revealAvailableLists(), INITIAL_DIRECTORY_WAIT_MS);
    return () => window.clearTimeout(deadline);
  }, [order]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const query = draft.trim();
    if (!query) {
      searchInputRef.current?.focus();
      return;
    }
    if (isSummaryPending) setOrder("summary-last");
    setSearch(previous => ({ query, attempt: previous.attempt + 1 }));
  }

  function closeSearch() {
    setDraft("");
    setSearch(previous => ({ query: "", attempt: previous.attempt }));
  }

  const appendNotice = order === "summary-last";
  const appendRequests = appendNotice || order === "requests-last";
  const requests = !search.query && incomingRequests > 0 && (
    <IncomingRequests
      key="incoming"
      listRef={incomingListRef}
      userId={userId}
      requestCount={incomingRequests}
      onOpenProfile={onOpenProfile}
    />
  );
  return <>
    <VisibilityLine userId={userId} />
    <div className={styles.toolbar}>
      <form className={styles.search} role="search" onSubmit={submitSearch}>
        <Search size={18} aria-hidden="true" />
        <input ref={searchInputRef} aria-label={t("공개 닉네임 검색")} placeholder={t("닉네임으로 친구 찾기")} maxLength={60} value={draft} onChange={event => setDraft(event.target.value)} />
        <button type="submit">{t("검색")}</button>
      </form>
    </div>
    <div className={order === "waiting" ? styles.directoryLists : undefined}>
      {!appendNotice && invitationNotice}
      {isSummaryPending && order === "waiting" && (
        <FriendsListSkeleton />
      )}
      {!appendRequests && requests}
      {search.query ? (
        <SearchResults
          key={`${search.query}:${search.attempt}`}
          userId={userId}
          query={search.query}
          onClose={closeSearch}
          onOpenProfile={onOpenProfile}
        />
      ) : (
        <>
          <FriendList
            userId={userId}
            onFindFriends={() => searchInputRef.current?.focus()}
            onOpenProfile={onOpenProfile}
          />
          <SentRequests userId={userId} onOpenProfile={onOpenProfile} />
        </>
      )}
      {appendNotice && invitationNotice}
      {appendRequests && requests}
    </div>
  </>;
}

function SearchResults({ userId, query, onClose, onOpenProfile }: {
  userId: string;
  query: string;
  onClose: () => void;
  onOpenProfile: ProfileOpener;
}) {
  const { t } = useI18n();
  const results = usePeoplePage(userId, "discover", { query });
  return <section>
    <div className={styles.searchHeading}>
      <h2>{t("‘{query}’ 검색 결과", { query })}</h2>
      <button type="button" onClick={onClose}>{t("목록으로")}</button>
    </div>
    <PeopleList userId={userId} people={results} emptyContent={<p>{t("검색 결과가 없어요.")}</p>} onOpenProfile={onOpenProfile} />
  </section>;
}

function IncomingRequests({ listRef, userId, requestCount, onOpenProfile }: {
  listRef: RefObject<HTMLElement | null>;
  userId: string;
  requestCount: number;
  onOpenProfile: ProfileOpener;
}) {
  const { t } = useI18n();
  const requests = usePeoplePage(userId, "incoming", { revision: requestCount });
  const requestsOnPreviousPages = (requests.page - 1) * PEOPLE_PER_PAGE;
  const pendingCount = Math.min(PEOPLE_PER_PAGE, Math.max(1, requestCount - requestsOnPreviousPages));
  return <section ref={listRef} className={styles.requestList} aria-busy={requests.list.loading}>
    <h2 className={styles.sectionLabel}>{t("받은 요청")}{" "}<span>{requestCount}</span></h2>
    <PeopleList
      userId={userId}
      people={requests}
      loadingCount={pendingCount}
      emptyContent={<p>{t("받은 친구 요청이 없어요.")}</p>}
      onOpenProfile={onOpenProfile}
    />
  </section>;
}

function FriendList({ userId, onFindFriends, onOpenProfile }: {
  userId: string;
  onFindFriends: () => void;
  onOpenProfile: ProfileOpener;
}) {
  const { t } = useI18n();
  const friends = usePeoplePage(userId, "friends");
  const { data } = friends.list;
  // The list is paged, so the total is only known when everyone fits on the first page.
  const isWholeList = data !== undefined && friends.page === 1 && !data.hasNext;
  return <section aria-busy={friends.list.loading}>
    <h2 className={styles.sectionLabel}>{t("친구")}{" "}{isWholeList && <span>{data.users.length}</span>}</h2>
    <PeopleList
      userId={userId}
      people={friends}
      emptyContent={<><p>{t("아직 친구가 없어요.")}</p><button type="button" onClick={onFindFriends}>{t("친구 찾기")}</button></>}
      onOpenProfile={onOpenProfile}
    />
  </section>;
}

function SentRequests({ userId, onOpenProfile }: { userId: string; onOpenProfile: ProfileOpener }) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const requests = usePeoplePage(userId, "outgoing");
  const { data } = requests.list;
  const countLabel = data && requests.page === 1 ? `${data.users.length}${data.hasNext ? "+" : ""}` : "";
  return <section className={styles.sentRequests}>
    <button type="button" className={styles.sentToggle} aria-expanded={isOpen} onClick={() => setIsOpen(open => !open)}>
      <span>{t("보낸 요청")}{" "}{countLabel}</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
    {isOpen && <PeopleList userId={userId} people={requests} loadingCount={1} emptyContent={<p>{t("보낸 친구 요청이 없어요.")}</p>} onOpenProfile={onOpenProfile} />}
  </section>;
}
