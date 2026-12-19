"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/moviemo/ui";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { fetchFilmListChoices } from "@/lib/api/film-lists";
import type { FilmListChoice } from "@/types/film-list";
import type { GroupAction, GroupMember } from "@/types/group";
import type { GroupMovieCategory } from "@/types/group-movie";
import { GroupMoviePicker } from "./group-movie-picker";
import panelStyles from "./groups-panel.module.css";
import styles from "./group-detail.module.css";

export type GroupShareKind = GroupMovieCategory | "lists";

const sheetTitles: Record<GroupShareKind, string> = {
  recommendation: "영화 추천",
  watched: "함께 본 영화 추가",
  lists: "리스트 올리기",
};

function ListChoices({ userId, isSaving, onSelect }: {
  userId: string;
  isSaving: boolean;
  onSelect: (listId: string) => void;
}) {
  const [lists, setLists] = useState<FilmListChoice[] | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchFilmListChoices(userId, controller.signal)
      .then(setLists)
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(error.message);
      });
    return () => controller.abort();
  }, [userId]);

  if (loadError) return <p role="alert">{loadError}</p>;
  if (!lists) return <ContentSkeleton variant="rows" count={3} label="리스트를 불러오는 중" />;

  return <div className={panelStyles.results}>
    {lists.map((filmList) =>
      <button type="button" key={filmList.id} disabled={isSaving} onClick={() => onSelect(filmList.id)}>
        {filmList.title} · {filmList.itemCount}편
      </button>)}
    {!lists.length && <p>공유할 내 리스트가 없어요.</p>}
  </div>;
}

export function GroupShareSheet({ kind, userId, groupId, members, isSaving, errorMessage, onAction, onClose }: {
  kind: GroupShareKind;
  userId: string;
  groupId: string;
  members: GroupMember[];
  isSaving: boolean;
  errorMessage: string;
  onAction: (action: GroupAction) => Promise<boolean>;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [watcherIds, setWatcherIds] = useState(() => members.map((member) => member.id));

  function toggleWatcher(memberId: string) {
    setWatcherIds((selectedIds) => selectedIds.includes(memberId)
      ? selectedIds.filter((selectedId) => selectedId !== memberId)
      : [...selectedIds, memberId]);
  }

  async function share(action: GroupAction) {
    if (await onAction(action)) onClose();
  }

  return <Modal title={sheetTitles[kind]} onClose={onClose}>
    <div className={styles.sheet}>
      {kind === "lists" && <p className={styles.sheetNote}>선택한 리스트는 그룹 멤버 모두가 볼 수 있어요.</p>}
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      {kind === "watched" && <>
        <span className={styles.label}>함께 본 사람</span>
        <div className={styles.chips}>
          {members.map((member) => <button type="button" key={member.id}
            aria-pressed={watcherIds.includes(member.id)} onClick={() => toggleWatcher(member.id)}>
            {member.name}
          </button>)}
        </div>
      </>}
      <div className={`${panelStyles.root} ${panelStyles.sheetScope}`}>
        {kind === "recommendation" && <label className={panelStyles.shareNote}>
          친구들에게 남길 한마디
          <input value={note} maxLength={200} placeholder="예: 이건 꼭 소리 켜고 봐"
            onChange={(event) => setNote(event.target.value)} />
        </label>}
        {kind === "lists"
          ? <ListChoices userId={userId} isSaving={isSaving}
            onSelect={(listId) => void share({ action: "list", groupId, listId, note: "" })} />
          : <GroupMoviePicker isSaving={isSaving} onSelect={(movie) =>
            void share({
              action: "movie",
              groupId,
              movie,
              note: note.trim(),
              category: kind,
              ...(kind === "watched" ? { watcherIds } : {}),
            })} />}
      </div>
    </div>
  </Modal>;
}
