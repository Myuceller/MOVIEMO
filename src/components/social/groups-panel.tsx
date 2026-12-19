"use client";
import { useEffect, useRef, useState } from "react";
import { trackFeature } from "@/lib/analytics/events";
import {
  fetchGroupOverview,
  fetchGroupDetail,
  fetchSharedGroupList,
  applyGroupAction,
} from "@/lib/api/groups";
import { publishSocialUpdate, requestSocial } from "@/lib/api/social";
import { formatGroupLocation, navigateToHash, type GroupLocation, type GroupSection } from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmList } from "@/types/film-list";
import type { SocialList, SocialProfile } from "@/types/social";
import type { GroupAction, GroupOverview, GroupDetail } from "@/types/group";
import { ListFilms } from "@/components/moviemo/film-list-gallery";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { GroupPhoto } from "./group-photo";
import { GroupPhotoPicker } from "./group-photo-picker";
import { GroupDetailView } from "./group-detail";
import { UserAvatar } from "@/components/profile/user-avatar";
import { ArrowLeft, Check } from "lucide-react";
import styles from "./groups-panel.module.css";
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
  const [isCreatingGroup, setCreatingGroup] = useState(false);
  const [isInvitingFriends, setInvitingFriends] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [newGroupPhoto, setNewGroupPhoto] = useState<string | null>(null);
  const [isPreparingPhoto, setPreparingPhoto] = useState(false);
  const [friendResult, setFriendResult] = useState<{
    key: string;
    friends: SocialProfile[];
    hasNext: boolean;
  } | null>(null);
  const [friendPage, setFriendPage] = useState(1);
  const [invitees, setInvitees] = useState<string[]>([]);
  const [openedList, setOpenedList] = useState<FilmList | null>(null);
  const [isLoadingSharedList, setLoadingSharedList] = useState(false);
  const sharedListRequestRef = useRef<AbortController | null>(null);
  const isGroupBusy = isSubmittingGroupAction || isLoadingSharedList;
  const currentGroupDetailError =
    groupDetailError?.groupId === groupId ? groupDetailError.message : "";
  const groupLoadError = groupId ? currentGroupDetailError : groupOverviewError;

  useEffect(() => {
    return () => sharedListRequestRef.current?.abort();
  }, [userId, groupId]);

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
  const friendKey = `${userId}:${friendPage}`;
  const friends = friendResult?.key === friendKey ? friendResult.friends : null;
  const hasNext = friendResult?.key === friendKey && friendResult.hasNext;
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
          setGroupDetailError({ groupId, message: error.message });
        }
      });
    return () => controller.abort();
  }, [userId, groupId, revision]);
  useEffect(() => {
    if (!isCreatingGroup && !isInvitingFriends) {
      return;
    }
    const controller = new AbortController();
    requestSocial<SocialList>(
      userId,
      new URLSearchParams({ tab: "friends", page: String(friendPage) }).toString(),
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setFriendResult({ key: friendKey, friends: data.users, hasNext: data.hasNext });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(error.message);
          setFriendResult({ key: friendKey, friends: [], hasNext: false });
        }
      });
    return () => controller.abort();
  }, [userId, isCreatingGroup, isInvitingFriends, friendPage, friendKey]);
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

  async function createPoll(action: GroupAction) {
    const response = await submitGroupAction(action);
    return response && "id" in response ? response.id : null;
  }

  function closeSharedFilmList() {
    sharedListRequestRef.current?.abort();
    sharedListRequestRef.current = null;
    setLoadingSharedList(false);
    setOpenedList(null);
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
    if (!groupId) {
      return;
    }
    closeSharedFilmList();
    const controller = new AbortController();
    sharedListRequestRef.current = controller;
    setLoadingSharedList(true);
    setError("");
    function isCurrentRequest() {
      return sharedListRequestRef.current === controller && !controller.signal.aborted;
    }
    try {
      const filmList = await fetchSharedGroupList({
        userId,
        groupId,
        listId,
        signal: controller.signal,
      });
      if (isCurrentRequest()) {
        setOpenedList(filmList);
      }
    } catch (error) {
      if (isCurrentRequest()) {
        setError(error instanceof Error ? error.message : "리스트를 불러오지 못했어요.");
      }
    } finally {
      if (isCurrentRequest()) {
        sharedListRequestRef.current = null;
        setLoadingSharedList(false);
      }
    }
  }
  function toggleInvitee(friendId: string) {
    setInvitees((selectedIds) =>
      selectedIds.includes(friendId)
        ? selectedIds.filter((selectedId) => selectedId !== friendId)
        : [...selectedIds, friendId],
    );
  }
  const openFriendInvitationForm = (create: boolean) => {
    closeSharedFilmList();
    setInvitees([]);
    if (create) setNewGroupPhoto(null);
    setFriendPage(1);
    setFriendResult(null);
    setCreatingGroup(create);
    setInvitingFriends(!create);
  };
  const isShowingDetail = !openedList && !isCreatingGroup && !isInvitingFriends
    && groupId !== null && groupDetail?.group.id === groupId;

  if (isShowingDetail) {
    return (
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
        errorMessage={error || currentGroupDetailError}
        isLoadingList={isLoadingSharedList}
        onCancelList={closeSharedFilmList}
        onSectionChange={selectSection}
        onBack={() => selectGroup(null)}
        onInvite={() => openFriendInvitationForm(false)}
        onAction={isGroupActionSaved}
        onCreatePoll={createPoll}
        onClearError={() => setError("")}
        onMovie={onMovie}
        onList={(listId) => void openSharedFilmList(listId)}
      />
    );
  }

  return (
    <section className={styles.root} aria-label="내 그룹">
      {groupLoadError && (
        <p role="alert" className={styles.error}>
          {groupLoadError}{" "}
          <button onClick={retryGroupLoad}>다시 시도</button>
        </p>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {isLoadingSharedList && (
        <p>
          <LoadingIndicator size="small" label="리스트를 불러오는 중…" />{" "}
          <button type="button" onClick={closeSharedFilmList}>취소</button>
        </p>
      )}
      {openedList ? (
        <>
          <button onClick={closeSharedFilmList}>← 그룹으로</button>
          <h2>{openedList.title}</h2>
          <p>{openedList.description}</p>
          <p>
            {openedList.items.length}편 · {openedList.ownerName}
          </p>
          <ListFilms list={openedList} onOpen={onMovie} />
        </>
      ) : isCreatingGroup || isInvitingFriends ? (
        <>
          <button
            type="button"
            className={styles.backButton}
            onClick={() => {
              setCreatingGroup(false);
              setInvitingFriends(false);
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" /> 돌아가기
          </button>
          <h2>{isCreatingGroup ? "그룹 만들기" : "친구 초대"}</h2>
          {isCreatingGroup && <GroupPhotoPicker userId={userId} hasPhoto={false} isSaving={isSubmittingGroupAction || isPreparingPhoto} onPreparingChange={setPreparingPhoto} onChoose={(photo) => { setNewGroupPhoto(photo); return true; }} />}
          {isCreatingGroup && (
            <label>
              그룹 이름
              <input
                value={groupName}
                maxLength={60}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="예: 주말 영화 모임"
              />
            </label>
          )}
          <p className={styles.inviteDescription}>친구가 초대를 수락하면 함께할 수 있어요.</p>
          <div className={styles.inviteListHeading}>
            <strong>친구 선택</strong>
            <span aria-live="polite">{invitees.length}명 선택</span>
          </div>
          <div className={styles.people}>
            {!friends ? (
              <ContentSkeleton variant="rows" count={3} label="친구 목록을 불러오는 중" />
            ) : (
              friends.map((friend) => (
                <label className={styles.inviteFriend} key={friend.id}>
                  <span className={styles.inviteAvatar} aria-hidden="true">
                    <UserAvatar userId={friend.id} name={friend.displayName} imageUrl={friend.avatarUrl} titleId={friend.equippedTitle} />
                  </span>
                  <span className={styles.inviteName}>{friend.displayName}</span>
                  <input
                    type="checkbox"
                    checked={invitees.includes(friend.id)}
                    onChange={() => toggleInvitee(friend.id)}
                  />
                  <span className={styles.inviteCheck} aria-hidden="true"><Check size={14} /></span>
                </label>
              ))
            )}
            {friends?.length === 0 && !error && <p className={styles.noInviteFriends}>초대할 친구가 없어요.</p>}
          </div>
          {(friendPage > 1 || hasNext) && <div className={`${styles.row} ${styles.invitePagination}`}>
            <button disabled={friendPage === 1} onClick={() => setFriendPage((p) => p - 1)}>
              이전
            </button>
            <span>
              {friendPage} 페이지
            </span>
            <button disabled={!hasNext} onClick={() => setFriendPage((p) => p + 1)}>
              다음
            </button>
          </div>}
          <button
            className={`${styles.primary} ${styles.inviteSubmit}`}
            disabled={
              isSubmittingGroupAction || isPreparingPhoto || (isCreatingGroup ? !groupName.trim() : !invitees.length)
            }
            onClick={async () => {
              const ok = await submitGroupAction(
                isCreatingGroup
                  ? { action: "create", name: groupName.trim(), invitees, ...(newGroupPhoto ? { photoBase64: newGroupPhoto } : {}) }
                  : { action: "invite", groupId: groupId!, invitees },
              );
              if (ok) {
                setCreatingGroup(false);
                setInvitingFriends(false);
                setGroupName("");
                setInvitees([]);
              }
            }}
          >
            {isCreatingGroup ? "그룹 만들기" : "초대 보내기"}
          </button>
        </>
      ) : groupId ? (
        <>
          <button onClick={() => selectGroup(null)}>← 내 그룹</button>
          {!currentGroupDetailError && (
            <ContentSkeleton variant="group-detail" label="그룹을 불러오는 중" />
          )}
        </>
      ) : (
        <>
          <div className={styles.row}>
            <h2>내 그룹</h2>
            <button className={styles.primary} onClick={() => openFriendInvitationForm(true)}>
              그룹 만들기
            </button>
          </div>
          {!groupOverview ? (
            !groupOverviewError && <ContentSkeleton variant="groups" label="그룹을 불러오는 중" />
          ) : (
            <>
              {groupOverview.invitations.length > 0 && (
                <>
                  <h3>받은 그룹 초대</h3>
                  {groupOverview.invitations.map((i) => (
                    <article className={styles.box} key={i.id}>
                      <strong>{i.name}</strong>
                      <p>{i.inviterName}님이 초대했어요.</p>
                      <div className={styles.row}>
                        <button
                          disabled={isSubmittingGroupAction}
                          onClick={() =>
                            void submitGroupAction({ action: "accept", groupId: i.id })
                          }
                        >
                          수락
                        </button>
                        <button
                          disabled={isSubmittingGroupAction}
                          onClick={() =>
                            void submitGroupAction({ action: "decline", groupId: i.id })
                          }
                        >
                          거절
                        </button>
                      </div>
                    </article>
                  ))}
                </>
              )}
              <div className={styles.groupList}>
                {groupOverview.groups.map((group) => (
                  <button
                    key={group.id}
                    onClick={() => selectGroup(group.id)}
                  >
                    <GroupPhoto userId={userId} groupId={group.id} hasPhoto={group.hasPhoto} />
                    <span className={styles.groupCardText}><strong>{group.name}</strong><small>멤버 {group.memberCount}명</small></span>
                    <span className={styles.groupCardArrow} aria-hidden="true">→</span>
                  </button>
                ))}
              </div>
              {!groupOverview.groups.length && (
                <div className={styles.empty}>
                  <p>아직 그룹이 없습니다</p>
                  <button className={styles.primary} onClick={() => openFriendInvitationForm(true)}>
                    ＋ 그룹 만들기
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
