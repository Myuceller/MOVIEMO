"use client";

import { SlidingGroup } from "@/components/ui/sliding-group";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Modal } from "@/components/moviemo/ui";
import { deadlineAfterDays, deadlineOnDate, formatPollDeadline } from "@/lib/group-poll";
import styles from "./group-detail.module.css";
import pollStyles from "./group-poll.module.css";

export interface PollDraft {
  title: string;
  closesAt: string | null;
  allowsMultiple: boolean;
  isAnonymous: boolean;
}

type DeadlineChoice = "threeDays" | "oneWeek" | "date" | "none";

const deadlineChoices: { id: DeadlineChoice; label: string }[] = [
  { id: "threeDays", label: defineMessage("3일 뒤") },
  { id: "oneWeek", label: defineMessage("일주일 뒤") },
  { id: "date", label: defineMessage("날짜 직접") },
  { id: "none", label: defineMessage("마감 없음") },
];

function formatDateInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function resolveDeadline(choice: DeadlineChoice, dateValue: string): Date | null {
  if (choice === "threeDays") return deadlineAfterDays(3, new Date());
  if (choice === "oneWeek") return deadlineAfterDays(7, new Date());
  if (choice === "date") return deadlineOnDate(dateValue);
  return null;
}

export function GroupPollForm({ isSaving, errorMessage, onCreate, onClose }: {
  isSaving: boolean;
  errorMessage: string;
  onCreate: (poll: PollDraft) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [deadlineChoice, setDeadlineChoice] = useState<DeadlineChoice>("threeDays");
  const [dateValue, setDateValue] = useState(() => formatDateInput(deadlineAfterDays(7, new Date())));
  const [allowsMultiple, setAllowsMultiple] = useState(true);
  const [isAnonymous, setAnonymous] = useState(false);
  const deadline = resolveDeadline(deadlineChoice, dateValue);
  const isDeadlineMissing = deadlineChoice !== "none"
    && (!deadline || deadline.getTime() <= new Date().getTime());

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSaving || !title.trim() || isDeadlineMissing) return;
    onCreate({
      title: title.trim(),
      closesAt: deadline?.toISOString() ?? null,
      allowsMultiple,
      isAnonymous,
    });
  }

  return <Modal title={t("새 투표")} onClose={onClose}>
    <form className={styles.sheet} onSubmit={handleSubmit}>
      <p className={styles.sheetNote}>{t("투표를 만든 뒤에는 그룹원 누구나 후보를 넣을 수 있어요.")}</p>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      <label className={styles.field}>
        <span>{t("제목")}</span>
        <input value={title} maxLength={60} placeholder={t("예: 크리스마스에 볼 영화")}
          onChange={(event) => setTitle(event.target.value)} />
      </label>
      <span className={styles.label}>{t("마감")}</span>
      <SlidingGroup className={pollStyles.deadlines} label={t("투표 마감")} value={deadlineChoice}>
        {deadlineChoices.map((choice) =>
          <button type="button" key={choice.id} aria-pressed={deadlineChoice === choice.id}
            onClick={() => setDeadlineChoice(choice.id)}>
            {t(choice.label)}
          </button>)}
      </SlidingGroup>
      <div className={styles.when}>
        {deadlineChoice === "date" && <input type="date" aria-label={t("마감 날짜")} value={dateValue}
          min={formatDateInput(new Date())} onChange={(event) => setDateValue(event.target.value)} />}
        {isDeadlineMissing
          ? t("지금보다 뒤의 날짜를 골라 주세요.")
          : formatPollDeadline(deadline?.toISOString() ?? null)}
      </div>
      <fieldset className={pollStyles.visibility} disabled={isSaving}>
        <legend className={styles.label}>{t("투표 방식")}</legend>
        <div className={pollStyles.choices}>
          <label>
            <input
              type="radio"
              name="voteVisibility"
              value="public"
              checked={!isAnonymous}
              onChange={() => setAnonymous(false)}
            />
            <Eye size={17} aria-hidden="true" />
            {t("공개 투표")}
          </label>
          <label>
            <input
              type="radio"
              name="voteVisibility"
              value="anonymous"
              checked={isAnonymous}
              onChange={() => setAnonymous(true)}
            />
            <EyeOff size={17} aria-hidden="true" />
            {t("익명 투표")}
          </label>
        </div>
        <p aria-live="polite">
          {isAnonymous
            ? t("그룹에는 영화별 득표수만 보여요. 마감 후에도 누가 어떤 영화를 골랐는지는 공개되지 않아요.")
            : t("투표 중에는 참여한 멤버끼리, 마감 후에는 모든 그룹원이 서로의 선택을 볼 수 있어요.")}
        </p>
      </fieldset>
      <button type="button" className={styles.switch} aria-pressed={allowsMultiple}
        onClick={() => setAllowsMultiple((value) => !value)}>
        {t("여러 편 고를 수 있게")}<i />
      </button>
      <div className={styles.foot}>
        <button type="submit" className={styles.main}
          disabled={isSaving || !title.trim() || isDeadlineMissing}>
          {t("만들고 후보 넣기")}
        </button>
      </div>
    </form>
  </Modal>;
}
