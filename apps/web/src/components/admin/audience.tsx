import { useI18n } from "@moviemo/i18n/client";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { findAchievement } from "@/lib/achievements";
import type { AchievementAudience, Period, TitleStats } from "@/types/admin";
import { count } from "./admin-data";
import { Directory } from "./directory";
import s from "./admin.module.css";

interface AudienceProps {
  title: TitleStats["titles"][number];
  period: Period;
  onSelect: (userId: string) => void;
  onClose: () => void;
}

export function AudienceDialog({ title, period, onSelect, onClose }: AudienceProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<AchievementAudience["mode"]>("holders");
  const achievement = findAchievement(title.id);
  const modes = [
    { id: "holders", label: t("보유자") },
    { id: "equipped", label: t("장착 중") },
    { id: "recent", label: t("{days}일간 획득", { days: period }) },
  ] as const;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={s.audience} aria-labelledby="audience-title" onCancel={onClose}>
      <div className={s.cardHead}>
        <div>
          <h2 id="audience-title">{t(achievement.title)}</h2>
          <p className={s.footnote}>{t(achievement.condition)}</p>
        </div>
        <button aria-label={t("닫기")} onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className={s.tabs} role="group" aria-label={t("획득 및 장착 현황")}>
        {modes.map((item) => (
          <button key={item.id} aria-pressed={item.id === mode} onClick={() => setMode(item.id)}>
            {item.label} <b>{count(title[item.id])}</b>
          </button>
        ))}
      </div>
      <Directory key={mode} audience={{ id: title.id, mode, period }} onSelect={onSelect} />
    </dialog>
  );
}
