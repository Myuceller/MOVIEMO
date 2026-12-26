"use client";

import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { ChevronRight, Search } from "lucide-react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { PeopleList, usePeoplePage } from "./people-list";
import { UserProfileDialog } from "./user-profile-dialog";
import styles from "./friends-tab.module.css";

type ProfileOpener = (profileId: string) => void;
type DirectoryOrder = "waiting" | "ready" | "summary-last" | "requests-last";
const INITIAL_DIRECTORY_WAIT_MS = 3_000;

/** The "친구" page: search, then incoming requests, friends and sent requests. */
export function FriendsDirectory({
  userId,
  incomingRequests,
  isSummaryPending,
  invitationNotice,
  onOpenMovie,
}: {
  userId: string;
  incomingRequests: number;
  isSummaryPending: boolean;
  invitationNotice: ReactNode;
  onOpenMovie: (movie: ArchiveMovie) => void;
}) {
  const [profileId, setProfileId] = useState<string | null>(null);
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
      onOpenProfile={setProfileId}
    />
  );
  return <>
    <div className={styles.toolbar}>
      <form className={styles.search} role="search" onSubmit={submitSearch}>
        <Search size={18} aria-hidden="true" />
        <input ref={searchInputRef} aria-label="공개 닉네임 검색" placeholder="닉네임으로 친구 찾기" maxLength={60} value={draft} onChange={event => setDraft(event.target.value)} />
        <button type="submit">검색</button>
      </form>
    </div>
    <div className={order === "waiting" ? styles.directoryLists : undefined}>
      {!appendNotice && invitationNotice}
      {isSummaryPending && order === "waiting" && (
        <ContentSkeleton variant="people" count={2} label="친구 요청과 초대를 확인하는 중" />
      )}
      {!appendRequests && requests}
      {search.query ? (
        <SearchResults
          key={`${search.query}:${search.attempt}`}
          userId={userId}
          query={search.query}
          onClose={closeSearch}
          onOpenProfile={setProfileId}
        />
      ) : (
        <>
          <FriendList
            userId={userId}
            onFindFriends={() => searchInputRef.current?.focus()}
            onOpenProfile={setProfileId}
          />
          <SentRequests userId={userId} onOpenProfile={setProfileId} />
        </>
      )}
      {appendNotice && invitationNotice}
      {appendRequests && requests}
    </div>
    {profileId && (
      <UserProfileDialog
        key={profileId}
        userId={userId}
        profileId={profileId}
        onClose={() => setProfileId(null)}
        onMovie={onOpenMovie}
      />
    )}
  </>;
}

function SearchResults({ userId, query, onClose, onOpenProfile }: {
  userId: string;
  query: string;
  onClose: () => void;
  onOpenProfile: ProfileOpener;
}) {
  const results = usePeoplePage(userId, "discover", { query });
  return <section>
    <div className={styles.searchHeading}>
      <h2>‘{query}’ 검색 결과</h2>
      <button type="button" onClick={onClose}>목록으로</button>
    </div>
    <PeopleList userId={userId} people={results} emptyContent={<p>검색 결과가 없어요.</p>} onOpenProfile={onOpenProfile} />
  </section>;
}

function IncomingRequests({ listRef, userId, requestCount, onOpenProfile }: {
  listRef: RefObject<HTMLElement | null>;
  userId: string;
  requestCount: number;
  onOpenProfile: ProfileOpener;
}) {
  const requests = usePeoplePage(userId, "incoming", { revision: requestCount });
  return <section ref={listRef} className={styles.requestList} aria-busy={requests.list.loading}>
    <h2 className={styles.sectionLabel}>받은 요청 <span>{requestCount}</span></h2>
    <PeopleList userId={userId} people={requests} loadingCount={1} emptyContent={<p>받은 친구 요청이 없어요.</p>} onOpenProfile={onOpenProfile} />
  </section>;
}

function FriendList({ userId, onFindFriends, onOpenProfile }: {
  userId: string;
  onFindFriends: () => void;
  onOpenProfile: ProfileOpener;
}) {
  const friends = usePeoplePage(userId, "friends");
  const { data } = friends.list;
  // The list is paged, so the total is only known when everyone fits on the first page.
  const isWholeList = data !== undefined && friends.page === 1 && !data.hasNext;
  return <section aria-busy={friends.list.loading}>
    <h2 className={styles.sectionLabel}>친구 {isWholeList && <span>{data.users.length}</span>}</h2>
    <PeopleList
      userId={userId}
      people={friends}
      emptyContent={<><p>아직 친구가 없어요.</p><button type="button" onClick={onFindFriends}>친구 찾기</button></>}
      onOpenProfile={onOpenProfile}
    />
  </section>;
}

function SentRequests({ userId, onOpenProfile }: { userId: string; onOpenProfile: ProfileOpener }) {
  const [isOpen, setIsOpen] = useState(false);
  const requests = usePeoplePage(userId, "outgoing");
  const { data } = requests.list;
  const countLabel = data && requests.page === 1 ? `${data.users.length}${data.hasNext ? "+" : ""}` : "";
  return <section className={styles.sentRequests}>
    <button type="button" className={styles.sentToggle} aria-expanded={isOpen} onClick={() => setIsOpen(open => !open)}>
      <span>보낸 요청 {countLabel}</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
    {isOpen && <PeopleList userId={userId} people={requests} loadingCount={1} emptyContent={<p>보낸 친구 요청이 없어요.</p>} onOpenProfile={onOpenProfile} />}
  </section>;
}
