"use client";
import { useState, type FormEvent } from "react";
import { Modal } from "@/components/moviemo/ui";
import { deadlineAfterDays, deadlineOnDate, formatPollDeadline } from "@/lib/group-poll";
import styles from "./group-detail.module.css";

type DeadlineChoice = "threeDays" | "oneWeek" | "date" | "none";

const deadlineChoices: { id: DeadlineChoice; label: string }[] = [
  { id: "threeDays", label: "3일 뒤" },
  { id: "oneWeek", label: "일주일 뒤" },
  { id: "date", label: "날짜 직접" },
  { id: "none", label: "마감 없음" },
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
  onCreate: (poll: { title: string; closesAt: string | null; allowsMultiple: boolean }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [deadlineChoice, setDeadlineChoice] = useState<DeadlineChoice>("threeDays");
  const [dateValue, setDateValue] = useState(() => formatDateInput(deadlineAfterDays(7, new Date())));
  const [allowsMultiple, setAllowsMultiple] = useState(true);
  const deadline = resolveDeadline(deadlineChoice, dateValue);
  const isDeadlineMissing = deadlineChoice !== "none"
    && (!deadline || deadline.getTime() <= new Date().getTime());

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || isDeadlineMissing) return;
    onCreate({ title: title.trim(), closesAt: deadline?.toISOString() ?? null, allowsMultiple });
  }

  return <Modal title="새 투표" onClose={onClose}>
    <form className={styles.sheet} onSubmit={handleSubmit}>
      <p className={styles.sheetNote}>후보는 만든 뒤에 누구나 넣을 수 있어요.</p>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      <label className={styles.field}>
        <span>제목</span>
        <input value={title} maxLength={60} placeholder="예: 크리스마스에 볼 영화"
          onChange={(event) => setTitle(event.target.value)} />
      </label>
      <span className={styles.label}>마감</span>
      <div className={styles.chips} role="group" aria-label="투표 마감">
        {deadlineChoices.map((choice) =>
          <button type="button" key={choice.id} aria-pressed={deadlineChoice === choice.id}
            onClick={() => setDeadlineChoice(choice.id)}>
            {choice.label}
          </button>)}
      </div>
      <div className={styles.when}>
        {deadlineChoice === "date" && <input type="date" aria-label="마감 날짜" value={dateValue}
          min={formatDateInput(new Date())} onChange={(event) => setDateValue(event.target.value)} />}
        {isDeadlineMissing
          ? "지금보다 뒤의 날짜를 골라 주세요."
          : formatPollDeadline(deadline?.toISOString() ?? null)}
      </div>
      <button type="button" className={styles.switch} aria-pressed={allowsMultiple}
        onClick={() => setAllowsMultiple((value) => !value)}>
        여러 편 고를 수 있게<i />
      </button>
      <div className={styles.foot}>
        <button type="submit" className={styles.main}
          disabled={isSaving || !title.trim() || isDeadlineMissing}>
          만들고 후보 넣기
        </button>
      </div>
    </form>
  </Modal>;
}
