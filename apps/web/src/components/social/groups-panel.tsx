"use client";

import { useI18n } from "@moviemo/i18n/client";
import { SOCIAL_UPDATED } from "@/lib/api/social";
import { useEffect, useState } from "react";
import { trackFeature } from "@/lib/analytics/events";
import {
  GroupRequestError,
  fetchGroupOverview,
  fetchGroupDetail,
  applyGroupAction,
} from "@/lib/api/groups";
import { publishSocialUpdate } from "@/lib/api/social";
import {
  formatGroupLocation,
  navigateToHash,
  type GroupLocation,
  type GroupSection,
} from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { GroupAction, GroupOverview, GroupDetail } from "@/types/group";
import { GroupDetailSkeleton } from "./group-skeletons";
import { GroupBackButton } from "./group-navigation";
import { GroupPhotoPicker } from "./group-photo-picker";
import { GroupDetailView } from "./group-detail";
import { GroupInviteSheet } from "./group-invite-sheet";
import { GroupList } from "./group-list";
import { GroupSharedList } from "./group-shared-list";
import { useGroupShareHistory } from "./use-group-share-history";
import styles from "./group-detail.module.css";
export function GroupsPanel({
  userId,
  onMovie,
  groupLocation,
  incomingInvitations,
}: {
  userId: string;
  onMovie: (movie: ArchiveMovie) => void;
  groupLocation: GroupLocation;
  incomingInvitations: number;
}) {
  const { t } = useI18n();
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
  const { openedShareId, openShare, closeShare } = useGroupShareHistory(groupId, section);
  const currentGroupDetailError =
    groupDetailError?.groupId === groupId ? groupDetailError.message : "";

  useEffect(() => {
    function refreshAfterBlock(event: Event) {
      if (!(event instanceof CustomEvent) || event.detail.userId !== userId) return;
      setGroupDetail(null);
      setRevision(value => value + 1);
    }
    window.addEventListener(SOCIAL_UPDATED, refreshAfterBlock);
    return () => window.removeEventListener(SOCIAL_UPDATED, refreshAfterBlock);
  }, [userId]);

  useEffect(() => {
    if (isSubmittingGroupAction) {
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
  }, [isSubmittingGroupAction]);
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
            setGroupDetail(null);
          }
          setGroupDetailError({ groupId, message: error.message });
        }
      });
    return () => controller.abort();
  }, [userId, groupId, revision]);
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
      setError(error instanceof Error ? error.message : t("요청에 실패했어요."));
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
      setError(error instanceof Error ? error.message : t("요청에 실패했어요."));
    } finally {
      setSubmittingGroupAction(false);
    }
  }

  async function createPoll(action: GroupAction) {
    const response = await submitGroupAction(action);
    return response && "id" in response ? response.id : null;
  }

  function selectGroup(nextGroupId: string | null) {
    setError("");
    setGroupDetail(null);
    setGroupDetailError(null);
    navigateToHash(formatGroupLocation({ groupId: nextGroupId, section: "polls" }));
  }

  function selectSection(nextSection: GroupSection) {
    if (!groupId) return;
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

  function openInviteSheet(mode: "create" | "invite") {
    setError("");
    setInviteSheet(mode);
  }

  function closeInviteSheet() {
    setError("");
    setInviteSheet(null);
  }

  if (groupId && groupDetail?.group.id === groupId) {
    if (section === "lists" && openedShareId) {
      // A re-share of the same list cannot restore a revoked share's notes.
      const share = groupDetail.shares.find(entry => entry.id === openedShareId);
      return <GroupSharedList
        key={openedShareId}
        userId={userId}
        groupId={groupId}
        listId={share?.listId ?? null}
        onBack={closeShare}
        onMovie={onMovie}
      />;
    }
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
              isSaving={isSubmittingGroupAction}
              onChoose={(photoBase64) => isGroupActionSaved({ action: "setPersonalPhoto", groupId, photoBase64 })}
              onReset={() => isGroupActionSaved({ action: "setPersonalPhoto", groupId, photoBase64: null })}
            />
          }
          isSaving={isSubmittingGroupAction}
          errorMessage={inviteSheet ? "" : error || currentGroupDetailError}
          onSectionChange={selectSection}
          onBack={() => selectGroup(null)}
          onInvite={() => openInviteSheet("invite")}
          onLeave={() => void leaveGroup(groupId)}
          onAction={isGroupActionSaved}
          onCreatePoll={createPoll}
          onClearError={() => setError("")}
          onMovie={onMovie}
          onList={openShare}
        />
        {inviteSheet === "invite" && (
          <GroupInviteSheet
            userId={userId}
            groupId={groupId}
            memberIds={groupDetail.members.map((member) => member.id)}
            invitedIds={groupDetail.pendingInvites.map((invitee) => invitee.id)}
            isSaving={isSubmittingGroupAction}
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
        <GroupBackButton onBack={() => selectGroup(null)} />
        {currentGroupDetailError ? (
          <p role="alert" className={styles.alert}>
            {currentGroupDetailError}{" "}
            <button type="button" className={styles.link} onClick={retryGroupLoad}>{t("다시 시도")}</button>
          </p>
        ) : (
          <GroupDetailSkeleton section={section} />
        )}
      </div>
    );
  }

  return (
    <>
      <GroupList
        userId={userId}
        overview={groupOverview}
        incomingInvitations={incomingInvitations}
        isSaving={isSubmittingGroupAction}
        errorMessage={inviteSheet ? "" : error || groupOverviewError}
        onCreate={() => openInviteSheet("create")}
        onSelect={selectGroup}
        onRespond={(invitedGroupId, action) => void submitGroupAction({ action, groupId: invitedGroupId })}
        onRetry={retryGroupLoad}
      />
      {inviteSheet === "create" && (
        <GroupInviteSheet
          userId={userId}
          isSaving={isSubmittingGroupAction}
          errorMessage={error}
          onAction={isGroupActionSaved}
          onClose={closeInviteSheet}
        />
      )}
    </>
  );
}
