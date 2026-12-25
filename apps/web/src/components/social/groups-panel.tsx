"use client";
import { SOCIAL_UPDATED } from "@/lib/api/social";
import { useCallback, useEffect, useRef, useState } from "react";
import { trackFeature } from "@/lib/analytics/events";
import {
  GroupRequestError,
  fetchGroupOverview,
  fetchGroupDetail,
  fetchSharedGroupList,
  applyGroupAction,
} from "@/lib/api/groups";
import { publishSocialUpdate } from "@/lib/api/social";
import {
  formatGroupLocation,
  navigateToHash,
  parseGroupLocation,
  readLocationHash,
  subscribeToLocation,
  type GroupLocation,
  type GroupSection,
} from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmList } from "@/types/film-list";
import type { GroupAction, GroupOverview, GroupDetail } from "@/types/group";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { GroupPhotoPicker } from "./group-photo-picker";
import { GroupDetailView } from "./group-detail";
import { GroupInviteSheet } from "./group-invite-sheet";
import { GroupList } from "./group-list";
import { GroupSharedList } from "./group-shared-list";
import { ArrowLeft } from "lucide-react";
import styles from "./group-detail.module.css";
export function GroupsPanel({
  userId,
  onMovie,
  groupLocation,
}: {
  userId: string;
  onMovie: (movie: ArchiveMovie) => void;
  groupLocation: GroupLocation;
}) {
  const [groupOverview, setGroupOverview] = useState<GroupOverview | null>(null);
  const [groupOverviewError, setGroupOverviewError] = useState("");
  const { groupId, section } = groupLocation;
  const [groupDetail, setGroupDetail] = useState<GroupDetail | null>(null);
  const [groupDetailError, setGroupDetailError] = useState<{
    groupId: string;
    message: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [isSubmittingGroupAction, setSubmittingGroupAction] = useState(false);
  const [revision, setRevision] = useState(0);
  /** The open sheet: a new group, or more friends for the open one. */
  const [inviteSheet, setInviteSheet] = useState<"create" | "invite" | null>(null);
  const [openedList, setOpenedList] = useState<{ shareId: string; filmList: FilmList } | null>(null);
  const [isLoadingSharedList, setLoadingSharedList] = useState(false);
  const sharedListRequestRef = useRef<AbortController | null>(null);
  const isGroupBusy = isSubmittingGroupAction || isLoadingSharedList;
  const currentGroupDetailError =
    groupDetailError?.groupId === groupId ? groupDetailError.message : "";

  const closeSharedFilmList = useCallback(() => {
    sharedListRequestRef.current?.abort();
    sharedListRequestRef.current = null;
    setLoadingSharedList(false);
    setOpenedList(null);
  }, []);

  useEffect(() => {
    function closeListOutsideListsTab() {
      const currentLocation = parseGroupLocation(readLocationHash());
      if (currentLocation?.groupId !== groupId || currentLocation?.section !== "lists") {
        closeSharedFilmList();
      }
    }
    function refreshAfterBlock(event: Event) {
      if (!(event instanceof CustomEvent) || event.detail.userId !== userId) return;
      closeSharedFilmList();
      setGroupDetail(null);
      setRevision(value => value + 1);
    }
    window.addEventListener(SOCIAL_UPDATED, refreshAfterBlock);
    const unsubscribeLocation = subscribeToLocation(closeListOutsideListsTab);
    return () => {
      window.removeEventListener(SOCIAL_UPDATED, refreshAfterBlock);
      unsubscribeLocation();
      sharedListRequestRef.current?.abort();
    };
  }, [userId, groupId, closeSharedFilmList]);

  useEffect(() => {
    if (isGroupBusy) {
      return;
    }
    function refreshVisibleGroup() {
      if (document.visibilityState === "visible") {
        setRevision((value) => value + 1);
      }
    }
    const intervalId = window.setInterval(refreshVisibleGroup, 30_000);
    window.addEventListener("focus", refreshVisibleGroup);
    document.addEventListener("visibilitychange", refreshVisibleGroup);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshVisibleGroup);
      document.removeEventListener("visibilitychange", refreshVisibleGroup);
    };
  }, [isGroupBusy]);
  useEffect(() => {
    if (groupId) return;
    const controller = new AbortController();
    fetchGroupOverview({ userId, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setGroupOverview(data);
          setGroupOverviewError("");
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setGroupOverviewError(error.message);
        }
      });
    return () => controller.abort();
  }, [userId, groupId, revision]);
  useEffect(() => {
    if (!groupId) {
      return;
    }
    const controller = new AbortController();
    fetchGroupDetail({ userId, groupId, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setGroupDetail(data);
          setGroupDetailError(null);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          if (error instanceof GroupRequestError && [401, 403, 404].includes(error.status)) {
            closeSharedFilmList();
            setGroupDetail(null);
          }
          setGroupDetailError({ groupId, message: error.message });
        }
      });
    return () => controller.abort();
  }, [userId, groupId, revision, closeSharedFilmList]);
  /** Saves the change, then reloads the open group so the screen shows it before this resolves. */
  async function submitGroupAction(action: GroupAction) {
    setSubmittingGroupAction(true);
    setError("");
    try {
      const response = await applyGroupAction({ userId, action });
      trackFeature("group_action_submitted");
      if (action.action === "accept" || action.action === "decline") publishSocialUpdate(userId);
      if (groupId) {
        // The change is saved even if this reload fails; the revision below retries it.
        const detail = await fetchGroupDetail({ userId, groupId }).catch(() => null);
        if (detail) setGroupDetail(detail);
      }
      setRevision((value) => value + 1);
      return response;
    } catch (error) {
      setError(error instanceof Error ? error.message : "요청에 실패했어요.");
      return null;
    } finally {
      setSubmittingGroupAction(false);
    }
  }

  async function isGroupActionSaved(action: GroupAction) {
    return Boolean(await submitGroupAction(action));
  }

  async function leaveGroup(leftGroupId: string) {
    setSubmittingGroupAction(true);
    setError("");
    try {
      // Nothing to reload here: the group is no longer readable once the viewer has left it.
      await applyGroupAction({ userId, action: { action: "leaveGroup", groupId: leftGroupId } });
      setGroupOverview(null);
      selectGroup(null);
      setRevision((value) => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : "요청에 실패했어요.");
    } finally {
      setSubmittingGroupAction(false);
    }
  }

  async function createPoll(action: GroupAction) {
    const response = await submitGroupAction(action);
    return response && "id" in response ? response.id : null;
  }

  function selectGroup(nextGroupId: string | null) {
    closeSharedFilmList();
    setError("");
    setGroupDetail(null);
    setGroupDetailError(null);
    navigateToHash(formatGroupLocation({ groupId: nextGroupId, section: "polls" }));
  }

  function selectSection(nextSection: GroupSection) {
    if (!groupId) return;
    if (nextSection !== "lists") closeSharedFilmList();
    navigateToHash(formatGroupLocation({ groupId, section: nextSection }));
  }

  function retryGroupLoad() {
    if (groupId) {
      setGroupDetailError(null);
    } else {
      setGroupOverviewError("");
    }
    setRevision((value) => value + 1);
  }

  async function openSharedFilmList(listId: string) {
    const share = groupDetail?.shares.find((entry) => entry.listId === listId);
    if (!groupId || section !== "lists" || !share) {
      return;
    }
    closeSharedFilmList();
    const controller = new AbortController();
    sharedListRequestRef.current = controller;
    setLoadingSharedList(true);
    setError("");
    function isCurrentRequest() {
      const currentLocation = parseGroupLocation(readLocationHash());
      return sharedListRequestRef.current === controller && !controller.signal.aborted
        && currentLocation?.groupId === groupId && currentLocation.section === "lists";
    }
    try {
      const filmList = await fetchSharedGroupList({
        userId,
        groupId,
        listId,
        signal: controller.signal,
      });
      if (isCurrentRequest()) {
        setOpenedList({ shareId: share.id, filmList });
      }
    } catch (error) {
      if (isCurrentRequest()) {
        setError(error instanceof Error ? error.message : "리스트를 불러오지 못했어요.");
        setRevision((value) => value + 1);
      }
    } finally {
      if (isCurrentRequest()) {
        sharedListRequestRef.current = null;
        setLoadingSharedList(false);
      }
    }
  }
  function openInviteSheet(mode: "create" | "invite") {
    setError("");
    setInviteSheet(mode);
  }

  function closeInviteSheet() {
    setError("");
    setInviteSheet(null);
  }

  // 같은 리스트가 다시 공유돼도 취소된 공유의 메모를 보여주지 않는다.
  if (
    section === "lists" &&
    openedList &&
    groupDetail?.shares.some((share) => share.id === openedList.shareId)
  ) {
    return <GroupSharedList list={openedList.filmList} onBack={closeSharedFilmList} onMovie={onMovie} />;
  }

  if (groupId && groupDetail?.group.id === groupId) {
    return (
      <>
        <GroupDetailView
          userId={userId}
          detail={groupDetail}
          section={section}
          photo={
            <GroupPhotoPicker
              key={groupId}
              compact
              userId={userId}
              groupId={groupId}
              hasPhoto={groupDetail.group.hasPhoto}
              hasPersonalPhoto={groupDetail.group.hasPersonalPhoto}
              revision={revision}
              isSaving={isGroupBusy}
              onChoose={(photoBase64) => isGroupActionSaved({ action: "setPersonalPhoto", groupId, photoBase64 })}
              onReset={() => isGroupActionSaved({ action: "setPersonalPhoto", groupId, photoBase64: null })}
            />
          }
          isSaving={isGroupBusy}
          errorMessage={inviteSheet ? "" : error || currentGroupDetailError}
          isLoadingList={isLoadingSharedList}
          onCancelList={closeSharedFilmList}
          onSectionChange={selectSection}
          onBack={() => selectGroup(null)}
          onInvite={() => openInviteSheet("invite")}
          onLeave={() => void leaveGroup(groupId)}
          onAction={isGroupActionSaved}
          onCreatePoll={createPoll}
          onClearError={() => setError("")}
          onMovie={onMovie}
          onList={(listId) => void openSharedFilmList(listId)}
        />
        {inviteSheet === "invite" && (
          <GroupInviteSheet
            userId={userId}
            groupId={groupId}
            memberIds={groupDetail.members.map((member) => member.id)}
            invitedIds={groupDetail.pendingInvites.map((invitee) => invitee.id)}
            isSaving={isGroupBusy}
            errorMessage={error}
            onAction={isGroupActionSaved}
            onClose={closeInviteSheet}
          />
        )}
      </>
    );
  }

  if (groupId) {
    return (
      <div className={styles.screen}>
        <div className={styles.top}>
          <button type="button" className={styles.back} onClick={() => selectGroup(null)}>
            <ArrowLeft size={18} aria-hidden="true" /> 그룹
          </button>
        </div>
        {currentGroupDetailError ? (
          <p role="alert" className={styles.alert}>
            {currentGroupDetailError}{" "}
            <button type="button" className={styles.link} onClick={retryGroupLoad}>다시 시도</button>
          </p>
        ) : (
          <ContentSkeleton variant="group-detail" label="그룹을 불러오는 중" />
        )}
      </div>
    );
  }

  return (
    <>
      <GroupList
        userId={userId}
        overview={groupOverview}
        isSaving={isGroupBusy}
        errorMessage={inviteSheet ? "" : error || groupOverviewError}
        onCreate={() => openInviteSheet("create")}
        onSelect={selectGroup}
        onRespond={(invitedGroupId, action) => void submitGroupAction({ action, groupId: invitedGroupId })}
        onRetry={retryGroupLoad}
      />
      {inviteSheet === "create" && (
        <GroupInviteSheet
          userId={userId}
          isSaving={isGroupBusy}
          errorMessage={error}
          onAction={isGroupActionSaved}
          onClose={closeInviteSheet}
        />
      )}
    </>
  );
}
