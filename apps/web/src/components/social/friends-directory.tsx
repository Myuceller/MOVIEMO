"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useRef, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { DirectoryTabs, type DirectoryTab } from "./directory-tabs";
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
  const [selectedTab, setSelectedTab] = useState<DirectoryTab>("friends");
  const friends = usePeoplePage(userId, "friends");
  const friendPage = friends.list.data;
  // 페이지가 더 있으면 첫 페이지 인원을 전체 친구 수로 표시하지 않는다.
  const friendCount = friendPage && friends.page === 1 && !friendPage.hasNext ? friendPage.users.length : undefined;
  const sent = usePeoplePage(userId, "outgoing");
  const sentPage = sent.list.data;
  const sentCount = sentPage && sent.page === 1 && sentPage.users.length > 0
    ? `${sentPage.users.length}${sentPage.hasNext ? "+" : ""}`
    : undefined;

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const query = draft.trim();
    if (!query) {
      searchInputRef.current?.focus();
      return;
    }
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
        <input ref={searchInputRef} aria-label={t("공개 닉네임 검색")} placeholder={t("닉네임 검색")} maxLength={60} value={draft} onChange={event => setDraft(event.target.value)} />
        <button type="submit">{t("검색")}</button>
      </form>
      <VisibilityLine userId={userId} />
    </div>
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
        <DirectoryTabs
          selected={selectedTab}
          friendCount={friendCount}
          incomingCount={isSummaryPending ? undefined : incomingRequests}
          outgoingCount={sentCount}
          onSelect={setSelectedTab}
        />
        {selectedTab === "friends" && (
          <section aria-label={t("내 친구")} aria-busy={friends.list.loading}>
            <PeopleList
              userId={userId}
              people={friends}
              emptyContent={<>
                <p>{t("아직 친구가 없어요.")}</p>
                <button type="button" onClick={() => searchInputRef.current?.focus()}>{t("친구 찾기")}</button>
              </>}
              onOpenProfile={onOpenProfile}
            />
          </section>
        )}
        {selectedTab === "incoming" && (
          <IncomingRequests userId={userId} requestCount={incomingRequests} onOpenProfile={onOpenProfile} />
        )}
        {selectedTab === "outgoing" && (
          <section className={styles.requestList} aria-label={t("보낸 요청")} aria-busy={sent.list.loading}>
            <PeopleList
              userId={userId}
              people={sent}
              loadingCount={1}
              emptyContent={<p>{t("보낸 친구 요청이 없어요.")}</p>}
              onOpenProfile={onOpenProfile}
            />
          </section>
        )}
      </>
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
