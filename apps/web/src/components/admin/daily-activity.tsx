import { useI18n } from "@moviemo/i18n/client";
import { Download } from "lucide-react";
import type { Day } from "@/types/admin";
import { count } from "./admin-data";
import s from "./admin.module.css";

function downloadDailyActivity(days: Day[], headings: string[]) {
  // 고정된 열만 내보낸다. 닉네임이나 자유 입력 텍스트는 포함하지 않는다.
  const rows = days.map((day) => [day.date, day.joined, day.writers, day.records, day.reviews]);
  const csv = [headings, ...rows].map((row) => row.join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "moviemo-" + days[0].date + "_" + days[days.length - 1].date + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DailyActivity({ days }: { days: Day[] }) {
  const { t } = useI18n();
  const headings = [t("날짜"), t("신규 프로필"), t("기록한 유저"), t("관람 기록"), t("리뷰")];
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2>{t("일별 상세")}</h2>
        <button className={s.csv} onClick={() => downloadDailyActivity(days, headings)}>
          <Download size={16} /> {t("CSV 저장")}
        </button>
      </div>
      <div className={s.dailyScroll}>
        <table className={s.daily}>
          <thead>
            <tr>
              {headings.map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((day) => (
              <tr key={day.date}>
                <th scope="row">
                  <time dateTime={day.date}>{day.date.slice(5).replace("-", "/")}</time>
                </th>
                <td>{count(day.joined)}</td>
                <td>{count(day.writers)}</td>
                <td>{count(day.records)}</td>
                <td>{count(day.reviews)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
