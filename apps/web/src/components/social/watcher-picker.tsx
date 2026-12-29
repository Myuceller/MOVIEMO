"use client";

import { useI18n } from "@moviemo/i18n/client";
import { Check } from "lucide-react";
import type { GroupMember } from "@/types/group";
import { MemberFace } from "./member-face";
import styles from "./watcher-picker.module.css";

interface WatcherPickerProps {
  userId: string;
  members: GroupMember[];
  watcherIds: string[];
  disabled: boolean;
  onChange: (watcherIds: string[]) => void;
}

export function WatcherPicker({ userId, members, watcherIds, disabled, onChange }: WatcherPickerProps) {
  const { t } = useI18n();
  const selectedIds = new Set(watcherIds);
  const viewer = members.find((member) => member.id === userId);
  const choices = viewer ? [viewer, ...members.filter((member) => member.id !== userId)] : members;

  function toggleWatcher(id: string) {
    if (selectedIds.has(id)) {
      onChange(watcherIds.filter((watcherId) => watcherId !== id));
    } else {
      onChange([...watcherIds, id]);
    }
  }

  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend>{t("함께 본 사람")}{" "}<span aria-live="polite">{t("{count}명", { count: watcherIds.length })}</span></legend>
      <p>{t("실제로 함께 본 멤버만 골라 주세요. 명단은 그룹에 공개돼요.")}</p>
      <div className={styles.choices}>
        {choices.map((member) => (
          <button
            type="button"
            key={member.id}
            aria-pressed={selectedIds.has(member.id)}
            onClick={() => toggleWatcher(member.id)}
          >
            <span aria-hidden="true" className={styles.icon}>
              {selectedIds.has(member.id)
                ? <Check size={16} strokeWidth={3} />
                : <MemberFace member={member} />}
            </span>
            <span>{member.name}{member.id === userId && t(" (나)")}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
