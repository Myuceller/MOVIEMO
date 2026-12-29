"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/moviemo/ui";
import { LoadingRegion, TextPlaceholder } from "./social-placeholder";
import { fetchFilmListChoices } from "@/lib/api/film-lists";
import type { FilmListChoice } from "@/types/film-list";
import type { GroupAction, GroupDetail } from "@/types/group";
import type { GroupMovieCategory } from "@/types/group-movie";
import { GroupMoviePicker } from "./group-movie-picker";
import { WatcherPicker } from "./watcher-picker";
import panelStyles from "./groups-panel.module.css";
import styles from "./group-detail.module.css";

export type GroupShareKind = GroupMovieCategory | "lists";

const sheetTitles: Record<GroupShareKind, string> = {
  recommendation: defineMessage("영화 추천"),
  watched: defineMessage("함께 본 영화 추가"),
  lists: defineMessage("리스트 올리기"),
};

function ListChoices({ userId, detail, isSaving, onShare }: {
  userId: string;
  detail: GroupDetail;
  isSaving: boolean;
  onShare: (listId: string) => void;
}) {
  const { t } = useI18n();
  const [lists, setLists] = useState<FilmListChoice[] | null>(null);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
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

  const sharedListIds = new Set(detail.shares.map((share) => share.listId));
  const availableLists = lists?.filter((filmList) => !sharedListIds.has(filmList.id));
  const selectedList = availableLists?.find((filmList) => filmList.id === selectedListId);

  if (availableLists?.length === 0) {
    return (
      <p>
        {t("이 그룹에 새로 올릴 리스트가 없어요. ‘친구만 보기’ 또는 ‘전체 공개’로 설정한 리스트만 올릴 수 있어요.")}
      </p>
    );
  }

  return (
    <>
      <p className={panelStyles.listNotice}>
        {t("〈{groupName}〉에 올리면 친구가 아닌 멤버와 나중에 들어오는 멤버도 영화별 메모와 이후 수정한 내용을 볼 수 있어요. ‘나만 보기’ 리스트는 올릴 수 없어요.", { groupName: detail.group.name })}
      </p>
      {availableLists ? (
        <div className={panelStyles.results}>
          {availableLists.map((filmList) => (
            <button
              key={filmList.id}
              type="button"
              className={panelStyles.listChoice}
              aria-pressed={selectedListId === filmList.id}
              disabled={isSaving}
              onClick={() => setSelectedListId(filmList.id)}
            >
              {filmList.title} · {t("{count}편", { count: filmList.itemCount })}
            </button>
          ))}
        </div>
      ) : (
        <LoadingRegion label={t("리스트를 불러오는 중")}>
          <div className={panelStyles.results}>
            {Array.from({ length: 3 }, (_, index) => (
              <button key={index} type="button" tabIndex={-1} className={panelStyles.listChoice}>
                <TextPlaceholder width="55%" />
              </button>
            ))}
          </div>
        </LoadingRegion>
      )}
      <div className={styles.foot}>
        <button
          type="button"
          className={styles.main}
          disabled={isSaving || !selectedList}
          onClick={() => selectedList && onShare(selectedList.id)}
        >
          {isSaving ? t("공유 중…") : t("선택한 리스트 공유하기")}
        </button>
      </div>
    </>
  );
}

export function GroupShareSheet({ kind, userId, detail, isSaving, errorMessage, onAction, onClose }: {
  kind: GroupShareKind;
  userId: string;
  detail: GroupDetail;
  isSaving: boolean;
  errorMessage: string;
  onAction: (action: GroupAction) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { group, members } = detail;
  const groupId = group.id;
  const [note, setNote] = useState("");
  const [listChoicesVersion, setListChoicesVersion] = useState(0);
  const [watcherIds, setWatcherIds] = useState([userId]);

  async function share(action: GroupAction) {
    if (await onAction(action)) {
      onClose();
    } else if (action.action === "list") {
      // 선택 후 다른 화면에서 비공개로 바뀐 리스트는 다시 제안하지 않는다.
      setListChoicesVersion((version) => version + 1);
    }
  }

  return <Modal title={t(sheetTitles[kind])} onClose={onClose}>
    <div className={styles.sheet}>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      {kind === "watched" && (
        <WatcherPicker
          userId={userId}
          members={members}
          watcherIds={watcherIds}
          onChange={setWatcherIds}
          disabled={isSaving}
        />
      )}
      <div className={`${panelStyles.root} ${panelStyles.sheetScope}`}>
        {kind === "recommendation" && <label className={panelStyles.shareNote}>
          {t("친구들에게 남길 한마디")}
          <input value={note} maxLength={200} placeholder={t("예: 이건 꼭 소리 켜고 봐")}
            onChange={(event) => setNote(event.target.value)} />
        </label>}
        {kind === "lists"
          ? <ListChoices
              key={`${userId}:${listChoicesVersion}`}
              userId={userId}
              detail={detail}
              isSaving={isSaving}
              onShare={(listId) => void share({ action: "list", groupId, listId, note: "" })}
            />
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
