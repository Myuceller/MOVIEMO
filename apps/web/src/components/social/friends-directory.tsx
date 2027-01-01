"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useRef, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { RequestButtons, type RequestTab } from "./request-buttons";
import { PeopleList, usePeoplePage } from "./people-list";
import { VisibilityLine } from "./visibility-line";
import styles from "./friends-tab.module.css";

type ProfileOpener = (profileId: string) => void;
const PEOPLE_PER_PAGE = 10;

export function FriendsDirectory({
  userId,
  incomingRequests,
  isSummaryPending,
  onOpenProfile,
}: {
  userId: string;
  incomingRequests: number;
  isSummaryPending: boolean;
  onOpenProfile: ProfileOpener;
}) {
  const { t } = useI18n();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState({ query: "", attempt: 0 });
  const [expanded, setExpanded] = useState<RequestTab | null>(null);
  const sent = usePeoplePage(userId, "outgoing");
  const sentPage = sent.list.data;
  const sentCount = sentPage && sent.page === 1
    ? `${sentPage.users.length}${sentPage.hasNext ? "+" : ""}`
    : undefined;

  function toggleRequests(tab: RequestTab) {
    setExpanded(current => current === tab ? null : tab);
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const query = draft.trim();
    if (!query) {
      searchInputRef.current?.focus();
      return;
    }
    setExpanded(null);
    setSearch(previous => ({ query, attempt: previous.attempt + 1 }));
  }

  function closeSearch() {
    setDraft("");
    setSearch(previous => ({ query: "", attempt: previous.attempt }));
  }

  return <>
    <div className={styles.toolbar}>
      <form className={styles.search} role="search" onSubmit={submitSearch}>
        <Search size={18} aria-hidden="true" />
        <input ref={searchInputRef} aria-label={t("공개 닉네임 검색")} placeholder={t("닉네임으로 친구 찾기")} maxLength={60} value={draft} onChange={event => setDraft(event.target.value)} />
        <button type="submit">{t("검색")}</button>
      </form>
      {!search.query && (
        <RequestButtons
          incomingCount={isSummaryPending ? undefined : incomingRequests}
          outgoingCount={sentCount}
          expanded={expanded}
          onToggle={toggleRequests}
        />
      )}
    </div>
    {expanded === "incoming" && (
      <IncomingRequests userId={userId} requestCount={incomingRequests} onOpenProfile={onOpenProfile} />
    )}
    {expanded === "outgoing" && (
      <section className={styles.requestList} aria-label={t("보낸 요청")}>
        <PeopleList
          userId={userId}
          people={sent}
          loadingCount={1}
          emptyContent={<p>{t("보낸 친구 요청이 없어요.")}</p>}
          onOpenProfile={onOpenProfile}
        />
      </section>
    )}
    {search.query ? (
      <SearchResults
        key={`${search.query}:${search.attempt}`}
        userId={userId}
        query={search.query}
        onClose={closeSearch}
        onOpenProfile={onOpenProfile}
      />
    ) : (
      <FriendList
        userId={userId}
        onFindFriends={() => searchInputRef.current?.focus()}
        onOpenProfile={onOpenProfile}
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

function IncomingRequests({ userId, requestCount, onOpenProfile }: {
  userId: string;
  requestCount: number;
  onOpenProfile: ProfileOpener;
}) {
  const { t } = useI18n();
  const requests = usePeoplePage(userId, "incoming", { revision: requestCount });
  const requestsOnPreviousPages = (requests.page - 1) * PEOPLE_PER_PAGE;
  const pendingCount = Math.min(PEOPLE_PER_PAGE, Math.max(1, requestCount - requestsOnPreviousPages));
  return <section aria-label={t("받은 요청")} className={styles.requestList} aria-busy={requests.list.loading}>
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
    <div className={styles.listHeading}>
      <h2 className={styles.sectionLabel}>{t("친구")}{" "}{isWholeList && <span>{data.users.length}</span>}</h2>
      <VisibilityLine userId={userId} />
    </div>
    <PeopleList
      userId={userId}
      people={friends}
      emptyContent={<><p>{t("아직 친구가 없어요.")}</p><button type="button" onClick={onFindFriends}>{t("친구 찾기")}</button></>}
      onOpenProfile={onOpenProfile}
    />
  </section>;
}
