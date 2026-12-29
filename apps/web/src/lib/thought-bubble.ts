import { SEOUL_OFFSET_MS } from "./korean-format";

/** "오늘은 뭐 보지…?" 말풍선을 언제 띄울지 정한다. 하루 첫 방문에 한 번, 금·토 저녁에 한 번 더. */
export type ThoughtSlot = { day: string; weekendEvening: boolean };
export type ThoughtSeen = { day: string; eveningDay: string };

const EVENING_HOUR = 18;

/** 한국 시간 기준의 날짜와, 금·토 저녁인지 여부. 한국은 서머타임이 없어 9시간을 더하면 된다. */
export function thoughtSlot(now: Date): ThoughtSlot {
  const seoul = new Date(now.getTime() + SEOUL_OFFSET_MS);
  const weekday = seoul.getUTCDay();
  return { day: seoul.toISOString().slice(0, 10), weekendEvening: (weekday === 5 || weekday === 6) && seoul.getUTCHours() >= EVENING_HOUR };
}

export function isThoughtDue(slot: ThoughtSlot, seen: ThoughtSeen): boolean {
  return seen.day !== slot.day || (slot.weekendEvening && seen.eveningDay !== slot.day);
}

/** 저녁에 처음 방문해 한 번 보여줬다면, 그 저녁 몫도 함께 쓴 것으로 친다. */
export function markThought(slot: ThoughtSlot, seen: ThoughtSeen): ThoughtSeen {
  return { day: slot.day, eveningDay: slot.weekendEvening ? slot.day : seen.eveningDay };
}

export function parseThoughtSeen(value: string): ThoughtSeen {
  const [day = "", eveningDay = ""] = value.split("|");
  return { day, eveningDay };
}

export function formatThoughtSeen({ day, eveningDay }: ThoughtSeen): string {
  return `${day}|${eveningDay}`;
}
