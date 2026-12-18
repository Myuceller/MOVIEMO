"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import posthog from "posthog-js";
import {
  fetchGroupOverview,
  fetchGroupDetail,
  fetchSharedGroupList,
  applyGroupAction,
} from "@/lib/api/groups";
import { publishSocialUpdate, requestSocial } from "@/lib/api/social";
import { fetchFilmListChoices } from "@/lib/api/film-lists";
import { GroupVoteQueue } from "@/lib/group-vote-queue";
import { formatGroupLocation, navigateToHash, type GroupLocation, type GroupSection } from "@/lib/group-navigation";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { FilmList, FilmListChoice } from "@/types/film-list";
import type { SocialList, SocialProfile } from "@/types/social";
import type { GroupAction, GroupOverview, GroupDetail } from "@/types/group";
import { ListFilms } from "@/components/scenelog/film-list-gallery";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { GroupMovieCategory } from "@/types/group-movie";
import { GroupMoviePicker } from "./group-movie-picker";
import { GroupDetailHeader } from "./group-detail-header";
import { GroupPhoto } from "./group-photo";
import { GroupPhotoPicker } from "./group-photo-picker";
import { UserAvatar } from "@/components/profile/user-avatar";
import { GroupShares } from "./group-shares";
import { ArrowLeft, Check, X } from "lucide-react";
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
  const voteRequestsRef = useRef(new GroupVoteQueue());
  const voteRevisionRef = useRef(0);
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
  const [shareType, setShareType] = useState<"movie" | "list" | null>(null);
  const [composerNavigation, setComposerNavigation] = useState(0);
  const shareComposerRef = useRef<HTMLDivElement>(null);
  const [lists, setLists] = useState<FilmListChoice[] | null>(null);
  const [listsFailed, setListsFailed] = useState(false);
  const [openedList, setOpenedList] = useState<FilmList | null>(null);
  const [isLoadingSharedList, setLoadingSharedList] = useState(false);
  const sharedListRequestRef = useRef<AbortController | null>(null);
  const [note, setNote] = useState("");
  const [movieCategory, setMovieCategory] = useState<GroupMovieCategory>("recommendation");
  const isGroupBusy = isSubmittingGroupAction || isLoadingSharedList;
  const currentGroupDetailError =
    groupDetailError?.groupId === groupId ? groupDetailError.message : "";
  const groupLoadError = groupId ? currentGroupDetailError : groupOverviewError;

  useEffect(() => {
    if (composerNavigation > 0) {
      shareComposerRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [composerNavigation]);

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
    const voteRevision = voteRevisionRef.current;
    fetchGroupDetail({ userId, groupId, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted && voteRevision === voteRevisionRef.current && !voteRequestsRef.current.hasPendingVote(groupId)) {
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
  useEffect(() => {
    if (shareType !== "list") {
      return;
    }
    const controller = new AbortController();
    fetchFilmListChoices(userId, controller.signal)
      .then(setLists)
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(error.message);
          setListsFailed(true);
        }
      });
    return () => controller.abort();
  }, [userId, shareType]);
  const submitGroupAction = useCallback(
    async (action: GroupAction) => {
      setSubmittingGroupAction(true);
      setError("");
      try {
        await applyGroupAction({ userId, action });
        posthog.capture("group_action_submitted", { group_action: action.action });
        if (action.action === "accept" || action.action === "decline") publishSocialUpdate(userId);
        setRevision((v) => v + 1);
        return true;
      } catch (error) {
        setError(error instanceof Error ? error.message : "요청에 실패했어요.");
        return false;
      } finally {
        setSubmittingGroupAction(false);
      }
    },
    [userId],
  );

  function updateDisplayedVote(targetGroupId: string, shareId: string | null) {
    setGroupDetail((detail) => {
      if (!detail || detail.group.id !== targetGroupId) return detail;
      return {
        ...detail,
        shares: detail.shares.map((share) => {
          const hasVote = share.id === shareId;
          if (share.myVote === hasVote) return share;
          return { ...share, myVote: hasVote, voteCount: share.voteCount + (hasVote ? 1 : -1) };
        }),
      };
    });
  }

  function submitVote(targetGroupId: string, shareId: string | null) {
    voteRevisionRef.current += 1;
    setError("");
    updateDisplayedVote(targetGroupId, shareId);
    void voteRequestsRef.current.enqueue({
      groupId: targetGroupId,
      shareId,
      initialShareId: groupDetail?.group.id === targetGroupId
        ? groupDetail.shares.find((share) => share.myVote)?.id ?? null
        : null,
      saveVote: (nextShareId) => applyGroupAction({ userId, action: { action: "vote", groupId: targetGroupId, shareId: nextShareId } }),
      onFailure: (confirmedShareId, error) => {
        updateDisplayedVote(targetGroupId, confirmedShareId);
        setError(error instanceof Error ? `투표를 저장하지 못했어요. ${error.message}` : "투표를 저장하지 못했어요. 다시 시도해 주세요.");
      },
      onSettled: () => {
        voteRevisionRef.current += 1;
        setRevision((value) => value + 1);
      },
    });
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
    setShareType(null);
    navigateToHash(formatGroupLocation({ groupId: nextGroupId, section: "recommendation" }));
  }

  function selectSection(nextSection: GroupSection) {
    if (!groupId) return;
    navigateToHash(formatGroupLocation({ groupId, section: nextSection }));
  }

  function openShareComposer(targetSection: GroupSection, shouldScroll = false) {
    closeSharedFilmList();
    if (targetSection === "lists") {
      if (shareType !== "list") {
        setLists(null);
        setListsFailed(false);
        setNote("");
      }
      setShareType("list");
    } else {
      if (shareType !== "movie") setNote("");
      setMovieCategory(targetSection);
      setShareType("movie");
    }
    if (shouldScroll) setComposerNavigation((version) => version + 1);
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
  async function shareMovie(movie: ArchiveMovie, category: GroupMovieCategory) {
    if (!groupId) {
      return;
    }
    const saved = await submitGroupAction({ action: "movie", groupId, movie, note, category });
    if (saved) {
      selectSection(category);
      setShareType(null);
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
      ) : groupId && groupDetail?.group.id === groupId ? (
        <>
          <GroupDetailHeader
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
                onChoose={(photoBase64) => submitGroupAction({ action: "setPersonalPhoto", groupId, photoBase64 })}
                onReset={() => submitGroupAction({ action: "setPersonalPhoto", groupId, photoBase64: null })}
              />
            }
            groupName={groupDetail.group.name}
            memberNames={groupDetail.members.map((member) => member.name)}
            canInvite={groupDetail.group.ownerId === userId}
            onBack={() => selectGroup(null)}
            onInvite={() => openFriendInvitationForm(false)}
            onShareMovie={() => openShareComposer(section === "lists" ? "recommendation" : section)}
            onShareList={() => openShareComposer("lists")}
          />
          {shareType && (
            <div ref={shareComposerRef} className={styles.shareComposer}>
              <div className={styles.shareComposerHeader}>
                <h3>{shareType === "movie" ? "영화 공유" : "내 리스트 공유"}</h3>
                <button type="button" className={styles.closeComposer} aria-label="공유 화면 닫기" onClick={() => setShareType(null)}><X size={18} aria-hidden="true" /></button>
              </div>
              {shareType === "movie" ? (
                <GroupMoviePicker
                  category={movieCategory}
                  onCategoryChange={setMovieCategory}
                  isSaving={isGroupBusy}
                  note={note}
                  onNoteChange={setNote}
                  onSelect={(movie, category) => void shareMovie(movie, category)}
                />
              ) : (
                <>
                  <p>
                    선택한 리스트는 그룹 멤버 모두가 볼 수 있어요.
                  </p>
                  <details className={styles.shareNote}>
                    <summary>＋ 한마디 남기기</summary>
                    <label><span className="sr-only">친구들에게 남길 한마디</span><input value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} placeholder="친구들에게 전하고 싶은 말" /></label>
                  </details>
                  <div className={styles.results}>
                    {lists?.map((filmList) => (
                      <button
                        key={filmList.id}
                        disabled={isGroupBusy}
                        onClick={async () => {
                          if (
                            await submitGroupAction({
                              action: "list",
                              groupId,
                              listId: filmList.id,
                              note,
                            })
                          ) {
                            selectSection("lists");
                            setShareType(null);
                          }
                        }}
                      >
                        {filmList.title} · {filmList.itemCount}편
                      </button>
                    ))}
                    {lists === null && !listsFailed ? (
                      <ContentSkeleton variant="rows" count={3} label="리스트를 불러오는 중" />
                    ) : (
                      lists?.length === 0 && <p>공유할 내 리스트가 없어요.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
          <GroupShares
            groupId={groupId}
            userId={userId}
            shares={groupDetail.shares}
            section={section}
            onSectionChange={selectSection}
            onAddToSection={(targetSection) => openShareComposer(targetSection, true)}
            onMovie={onMovie}
            onList={(id) => void openSharedFilmList(id)}
            onAction={submitGroupAction}
            onVote={submitVote}
            busy={isGroupBusy}
          />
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
