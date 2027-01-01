import { useI18n } from "@moviemo/i18n/client";
import { defineMessage } from "@moviemo/i18n";
import { useState } from "react";
import {
  ArrowUpRight,
  Flag,
  ShieldAlert,
  ChevronRight,
  Clapperboard,
  MessagesSquare,
  PenLine,
  Star,
  UserRoundPlus,
  UsersRound,
} from "lucide-react";
import type { Day, Overview, Period, Ranking } from "@/types/admin";
import { count, dateLabel, percent, useAdminQuery } from "./admin-data";
import { DailyActivity } from "./daily-activity";
import { Identity, Loading, Metric } from "./shared";
import s from "./admin.module.css";

const series = {
  records: defineMessage("관람 기록"),
  writers: defineMessage("기록한 유저"),
  joined: defineMessage("신규 프로필"),
  reviews: defineMessage("리뷰"),
};
type Series = keyof typeof series;

function Trend({ days }: { days: Day[] }) {
  const { t } = useI18n();
  const [field, setField] = useState<Series>("records");
  const [hover, setHover] = useState<number>();
  const maximum = Math.max(1, ...days.map((day) => day[field]));
  const unit = Math.pow(10, Math.max(0, Math.floor(Math.log10(maximum / 4))));
  const ceiling = Math.ceil(maximum / (4 * unit)) * 4 * unit;
  const x = (index: number) => (100 * index) / (days.length - 1);
  const y = (day: Day) => 100 - (day[field] / ceiling) * 100;
  const path = days.map((day, index) => (index ? "L" : "M") + x(index) + "," + y(day)).join(" ");
  const active = hover === undefined ? undefined : days[hover];
  const labels = days.length === 7 ? 7 : 6;
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2>{t("일별 활동 추이")}</h2>
        <select
          aria-label={t("그래프 지표")}
          value={field}
          onChange={(event) => setField(event.target.value as Series)}
        >
          {Object.entries(series).map(([id, label]) => (
            <option key={id} value={id}>
              {t(label)}
            </option>
          ))}
        </select>
      </div>
      <div className={s.chart}>
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className={s.gridline} style={{ top: index * 25 + "%" }}>
            <span>{count(((4 - index) * ceiling) / 4)}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#ff5524" stopOpacity=".24" />
              <stop offset="1" stopColor="#ff5524" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <path d={path + " L100 100 H0 Z"} fill="url(#area)" />
          <path
            d={path}
            vectorEffect="non-scaling-stroke"
            stroke="var(--orange)"
            fill="none"
            strokeWidth="2.7"
            strokeLinejoin="round"
          />
        </svg>
        {Array.from({ length: labels }, (_, i) => Math.round((i * (days.length - 1)) / (labels - 1))).map(
          (index) => (
            <span key={index} className={s.xLabel} style={{ left: x(index) + "%" }}>
              {days[index].date.slice(5).replace("-", "/")}
            </span>
          ),
        )}
        {active && hover !== undefined && (
          <div className={s.cursor} style={{ left: x(hover) + "%" }}>
            <i style={{ top: y(active) + "%" }} />
            <span style={x(hover) > 52 ? { right: 10 } : { left: 10 }}>
              {active.date}
              <b>
                {t(series[field])} · {count(active[field])}
              </b>
            </span>
          </div>
        )}
        <input
          type="range"
          aria-label={t("날짜별 수치")}
          min={0}
          max={days.length - 1}
          value={hover ?? days.length - 1}
          aria-valuetext={
            (active ?? days[days.length - 1]).date +
            " " +
            t(series[field]) +
            " " +
            (active ?? days[days.length - 1])[field]
          }
          onFocus={() => setHover(hover ?? days.length - 1)}
          onBlur={() => setHover(undefined)}
          onChange={(event) => setHover(Number(event.target.value))}
          onPointerLeave={() => setHover(undefined)}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const fraction = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
            setHover(Math.round(fraction * (days.length - 1)));
          }}
        />
      </div>
    </section>
  );
}

function Composition({ profiles, guests }: Overview) {
  const { t } = useI18n();
  const members = profiles - guests;
  const groups = [
    { label: t("회원"), total: members, href: "#users/members" },
    { label: t("게스트"), total: guests, href: "#users/guests" },
  ];
  const ratio = profiles ? (100 * members) / profiles : 0;
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2>{t("유저 구성")}</h2>
        <span>{t("현재 기준")}</span>
      </div>
      <div
        className={s.ring}
        style={
          profiles ? { background: "conic-gradient(var(--orange) " + ratio + "%, var(--inkBlue) 0)" } : {}
        }
      >
        <div>
          <strong>{count(profiles)}</strong>
          <span>{t("전체 유저")}</span>
        </div>
      </div>
      {groups.map(({ label, total, href }) => (
        <a href={href} className={s.legend} key={label}>
          <i />
          <span>{label}</span>
          <b>{t("{count}명", { count: total })}</b>
          <small>{percent(total, profiles)}</small>
          <ChevronRight size={14} />
        </a>
      ))}
    </section>
  );
}

function Rankings({ title, rows, unit = "record" }: { title: string; rows: Ranking[]; unit?: string }) {
  const { t } = useI18n();
  const highest = Math.max(...rows.map((row) => row.count), 1);
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2>{title}</h2>
        <span>{t("기록 기준")}</span>
      </div>
      {!rows.length && <p className={s.message}>{t("이 기간에 기록이 없어요.")}</p>}
      {rows.map((item, index) => (
        <div key={index} className={s.rank}>
          <span>{String(index + 1).padStart(2, "0")}</span>
          <div>
            <div className={s.ellipsis} title={item.name}>
              {item.name}
            </div>
            <div className={s.bar}>
              <i style={{ width: (item.count / highest) * 100 + "%" }} />
            </div>
          </div>
          <strong>
            {unit === "rating"
              ? t("{count}건", { count: item.count })
              : t("{count}회", { count: item.count })}
          </strong>
        </div>
      ))}
    </section>
  );
}

function Recent({ data, onSelect }: { data: Overview; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2>{t("최근 생성된 프로필")}</h2>
        <a href="#users">
          {t("전체 보기")} <ArrowUpRight size={15} />
        </a>
      </div>
      {!data.recent.length && <p className={s.message}>{t("생성된 프로필이 없어요.")}</p>}
      {data.recent.map((profile) => (
        <button key={profile.id} className={s.recent} onClick={() => onSelect(profile.id)}>
          <Identity {...profile} />
          <span>{profile.guest ? t("게스트") : t("회원")}</span>
          <time>{dateLabel(profile.joined)}</time>
          <ChevronRight size={15} />
        </button>
      ))}
    </section>
  );
}

interface ChangeProps {
  current: number | null;
  previous: number | null;
  digits?: number;
  unit?: string;
}

function Change({ current, previous, digits = 0, unit = "" }: ChangeProps) {
  const { t } = useI18n();
  if (current === null || previous === null) return null;
  const difference = Number((current - previous).toFixed(digits));
  const sign = difference > 0 ? "+" : "";
  return (
    <span
      className={s.change}
      data-direction={Math.sign(difference)}
      title={t("직전 기간 {count}", { count: Number(previous.toFixed(digits)) })}
    >
      {sign}
      {count(difference || 0)}
      {unit}
    </span>
  );
}

function Queue({ data }: { data: Overview }) {
  const { t } = useI18n();
  return (
    <div className={s.queue}>
      <a href="#users/reported" data-active={data.reported > 0}>
        <Flag size={16} />
        {t("신고 대기")} <b>{t("{count}명", { count: data.reported })}</b>
        <ChevronRight size={15} />
      </a>
      <a href="#users/restricted">
        <ShieldAlert size={16} />
        {t("작성 제한 중")} <b>{t("{count}명", { count: data.restricted })}</b>
        <ChevronRight size={15} />
      </a>
    </div>
  );
}

export function OverviewPanel({
  period,
  stats,
  onSelect,
}: {
  period: Period;
  stats: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const { data, error } = useAdminQuery<Overview>({ view: "overview", period });
  if (!data) return <Loading error={error} />;
  const sum = (field: Series) => data.days.reduce((result, day) => result + day[field], 0);
  const records = sum("records");
  const reviews = sum("reviews");
  const previous = data.previous;
  const today = data.days[data.days.length - 1];
  return (
    <>
      <div className={s.metrics}>
        {stats ? (
          <>
            <Metric
              label={t("평균 별점")}
              value={data.average?.toFixed(2) ?? "—"}
              change={<Change current={data.average} previous={previous.average} digits={2} />}
              detail={t("별점 {count}건", { count: data.rated })}
              tone="gold"
              icon={<Star />}
            />
            <Metric
              label={t("리뷰 작성률")}
              value={records ? percent(reviews, records) : "—"}
              detail={t("리뷰 {count}건", { count: reviews })}
              change={
                <Change
                  current={records ? (100 * reviews) / records : null}
                  previous={previous.records ? (100 * previous.reviews) / previous.records : null}
                  digits={1}
                  unit="%p"
                />
              }
              tone="blue"
              icon={<MessagesSquare />}
            />
            <Metric
              label={t("일평균 기록")}
              value={(records / period).toFixed(1)}
              change={<Change current={records / period} previous={previous.records / period} digits={1} />}
              detail={t("최근 {days}일 기준", { days: period })}
              tone="orange"
              icon={<Clapperboard />}
            />
            <Metric
              label={t("인당 기록")}
              value={data.writers ? (records / data.writers).toFixed(1) : "—"}
              change={
                <Change
                  current={data.writers ? records / data.writers : null}
                  previous={previous.writers ? previous.records / previous.writers : null}
                  digits={1}
                />
              }
              detail={t("기록한 유저 기준")}
              tone="teal"
              icon={<PenLine />}
            />
          </>
        ) : (
          <>
            <Metric
              label={t("전체 유저")}
              value={count(data.profiles)}
              detail={t("게스트 {count}명", { count: data.guests })}
              tone="orange"
              icon={<UsersRound />}
            />
            <Metric
              label={t("신규 프로필")}
              value={count(sum("joined"))}
              detail={t("오늘 {count}명", { count: today.joined })}
              change={<Change current={sum("joined")} previous={previous.joined} />}
              tone="blue"
              icon={<UserRoundPlus />}
            />
            <Metric
              label={t("관람 기록")}
              value={count(records)}
              detail={t("오늘 {count}건", { count: today.records })}
              change={<Change current={records} previous={previous.records} />}
              tone="teal"
              icon={<Clapperboard />}
            />
            <Metric
              label={t("기록한 유저")}
              value={count(data.writers)}
              detail={t("오늘 {count}명", { count: today.writers })}
              change={<Change current={data.writers} previous={previous.writers} />}
              tone="purple"
              icon={<PenLine />}
            />
          </>
        )}
      </div>
      <div className={s.contextLine}>
        <span>{t("직전 {days}일 대비 증감", { days: period })}</span>
        {!stats && <Queue data={data} />}
      </div>
      {stats ? (
        <>
          <div className={s.columns}>
            <Trend days={data.days} />
            <DailyActivity days={data.days} />
          </div>
          <div className={s.columns}>
            <Rankings title={t("인기 영화")} rows={data.movies} />
            <Rankings
              title={t("인기 장르")}
              rows={data.genres.map((row) => ({ ...row, name: t(row.name) }))}
            />
          </div>
          <Rankings
            title={t("별점 분포")}
            rows={data.ratings.map((row) => ({ ...row, name: "★ " + row.name }))}
            unit="rating"
          />
        </>
      ) : (
        <>
          <div className={s.charts}>
            <Trend days={data.days} />
            <Composition {...data} />
          </div>
          <div className={s.columns}>
            <Recent data={data} onSelect={onSelect} />
            <Rankings title={t("인기 영화 TOP 5")} rows={data.movies.slice(0, 5)} />
          </div>
        </>
      )}
      <p className={s.footnote}>
        {data.days[0].date} ~ {today.date} · {t("한국 시간 · 기록 작성일 기준, 재관람 포함")}
        {stats && t("· 한 영화에 여러 장르가 있으면 각 장르에 한 번씩 집계해요.")}
      </p>
    </>
  );
}
