import type { ReactNode } from "react";
import { getTodayInSeoul } from "@/lib/scene-model";
import styles from "./film-calendar.module.css";

interface CalendarDate {
  year: number;
  monthNumber: number;
  day: number;
  date: string;
  isToday: boolean;
}

export function CalendarGrid({ month, renderDay }: {
  month: string;
  renderDay?: (calendarDate: CalendarDate) => ReactNode;
}) {
  const [year, monthNumber] = month.split("-").map(Number);
  const firstDay = new Date(year, monthNumber - 1, 1).getDay();
  const days = new Date(year, monthNumber, 0).getDate();
  const cells = Math.ceil((firstDay + days) / 7) * 7;
  const currentDate = getTodayInSeoul();
  return (
    <div className={styles.calendar} aria-hidden={!renderDay}>
      <div className={styles.weekdays}>
        {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map(day => <span key={day}>{day}</span>)}
      </div>
      <div className={styles.grid}>
        {Array.from({ length: cells }, (_, index) => {
          const day = index - firstDay + 1;
          if (day < 1 || day > days) return <div className={styles.empty} key={index} />;
          const date = `${month}-${String(day).padStart(2, "0")}`;
          const isToday = date === currentDate;
          if (renderDay) return renderDay({ year, monthNumber, day, date, isToday });
          return (
            <div className={`${styles.day} ${isToday ? styles.today : ""}`} key={date}>
              <span className={styles.number}>{day}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
