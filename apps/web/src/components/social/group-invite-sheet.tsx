"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Modal } from "@/components/moviemo/ui";
import { UserAvatar } from "@/components/profile/user-avatar";
import { AvatarPlaceholder, LoadingRegion, TextPlaceholder } from "./social-placeholder";
import { requestSocial } from "@/lib/api/social";
import type { GroupAction } from "@/types/group";
import type { SocialList, SocialProfile } from "@/types/social";
import { GroupPhotoPicker } from "./group-photo-picker";
import styles from "./group-detail.module.css";

function useFriendPage(userId: string) {
  const [pageNumber, setPageNumber] = useState(1);
  const [result, setResult] = useState<{
    pageNumber: number;
    friends: SocialProfile[];
    hasNext: boolean;
    errorMessage: string;
  } | null>(null);
  const currentResult = result?.pageNumber === pageNumber ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ tab: "friends", page: String(pageNumber) }).toString();
    requestSocial<SocialList>(userId, query, undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({ pageNumber, friends: data.users, hasNext: data.hasNext, errorMessage: "" });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setResult({ pageNumber, friends: [], hasNext: false, errorMessage: error.message });
      });
    return () => controller.abort();
  }, [userId, pageNumber]);

  return { pageNumber, setPageNumber, currentResult };
}

/** Creates a group, or invites more friends when `groupId` is given. */
export function GroupInviteSheet({ userId, groupId, memberIds = [], invitedIds = [], isSaving, errorMessage, onAction, onClose }: {
  userId: string;
  groupId?: string;
  memberIds?: string[];
  invitedIds?: string[];
  isSaving: boolean;
  errorMessage: string;
  onAction: (action: GroupAction) => Promise<boolean>;
  onClose: () => void;
}) {
  const isCreating = !groupId;
  const [groupName, setGroupName] = useState("");
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [isPreparingPhoto, setPreparingPhoto] = useState(false);
  const [inviteeIds, setInviteeIds] = useState<string[]>([]);
  const { pageNumber, setPageNumber, currentResult } = useFriendPage(userId);
  const isReady = isCreating ? Boolean(groupName.trim()) : inviteeIds.length > 0;

  function toggleInvitee(friendId: string) {
    setInviteeIds((selectedIds) => selectedIds.includes(friendId)
      ? selectedIds.filter((selectedId) => selectedId !== friendId)
      : [...selectedIds, friendId]);
  }

  function describeSubmit() {
    if (isCreating) return "그룹 만들기";
    return inviteeIds.length ? `${inviteeIds.length}명 초대하기` : "친구를 골라 주세요";
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const photo = newPhoto ? { photoBase64: newPhoto } : {};
    const isSaved = await onAction(groupId
      ? { action: "invite", groupId, invitees: inviteeIds }
      : { action: "create", name: groupName.trim(), invitees: inviteeIds, ...photo });
    if (isSaved) onClose();
  }

  return <Modal title={isCreating ? "그룹 만들기" : "친구 초대"} onClose={onClose}>
    <form className={styles.sheet} onSubmit={(event) => void handleSubmit(event)}>
      <p className={styles.sheetNote}>친구가 초대를 수락하면 함께할 수 있어요.</p>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      {isCreating && <>
        <GroupPhotoPicker userId={userId} hasPhoto={false} isSaving={isSaving || isPreparingPhoto}
          onPreparingChange={setPreparingPhoto} onChoose={(photo) => {
            setNewPhoto(photo);
            return true;
          }} />
        <label className={styles.field}>
          <span>그룹 이름</span>
          <input value={groupName} maxLength={60} placeholder="예: 주말 영화 모임"
            onChange={(event) => setGroupName(event.target.value)} />
        </label>
      </>}
      <span className={styles.label}>친구 선택 {inviteeIds.length > 0 && `· ${inviteeIds.length}명`}</span>
      {!currentResult && (
        <LoadingRegion label="친구 목록을 불러오는 중">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className={styles.friendRow}>
              <AvatarPlaceholder />
              <span className={styles.friendName}><TextPlaceholder width="6em" /></span>
              <span className={styles.check} />
            </div>
          ))}
        </LoadingRegion>
      )}
      {currentResult?.errorMessage && <p role="alert" className={styles.alert}>
        {currentResult.errorMessage}
      </p>}
      {currentResult?.friends.map((friend) => {
        const isMember = memberIds.includes(friend.id);
        const isUnavailable = isMember || invitedIds.includes(friend.id);
        const isChosen = inviteeIds.includes(friend.id);
        return <button type="button" key={friend.id} className={styles.friendRow} disabled={isUnavailable}
          aria-pressed={isUnavailable ? undefined : isChosen} onClick={() => toggleInvitee(friend.id)}>
          <UserAvatar userId={friend.id} name={friend.displayName} imageUrl={friend.avatarUrl}
            titleId={friend.equippedTitle} />
          <span className={styles.friendName}>{friend.displayName}</span>
          {isUnavailable
            ? <small>{isMember ? "이미 멤버" : "초대 보냄"}</small>
            : <span className={styles.check} aria-hidden="true"><Check size={18} strokeWidth={3.5} /></span>}
        </button>;
      })}
      {currentResult && !currentResult.friends.length && !currentResult.errorMessage && <p className={styles.empty}>
        초대할 친구가 없어요.
      </p>}
      {(pageNumber > 1 || currentResult?.hasNext) && <div className={styles.links}>
        <button type="button" className={styles.link} disabled={pageNumber === 1}
          onClick={() => setPageNumber((page) => page - 1)}>이전</button>
        <button type="button" className={styles.link} disabled={!currentResult?.hasNext}
          onClick={() => setPageNumber((page) => page + 1)}>다음</button>
      </div>}
      <div className={styles.foot}>
        <button type="submit" className={styles.main} disabled={isSaving || isPreparingPhoto || !isReady}>
          {describeSubmit()}
        </button>
      </div>
    </form>
  </Modal>;
}
