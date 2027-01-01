import { useI18n } from "@moviemo/i18n/client";
import { defineMessage } from "@moviemo/i18n";
import { useState } from "react";
import { Crown, Medal, Search, Trophy } from "lucide-react";
import { achievements, findAchievement } from "@/lib/achievements";
import type { Period, TitleStats } from "@/types/admin";
import { count, percent, useAdminQuery } from "./admin-data";
import { Loading } from "./shared";
import s from "./admin.module.css";

const categories = Array.from(new Set(achievements.map((item) => item.category)));
const orderOptions = {
  holders: defineMessage("보유자 많은 순"),
  equipped: defineMessage("장착 많은 순"),
  recent: defineMessage("신규 획득순"),
  rare: defineMessage("희귀한 순"),
};

export function Titles({ period }: { period: Period }) {
  const { t } = useI18n();
  const { data, error } = useAdminQuery<TitleStats>({ view: "titles", period });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [order, setOrder] = useState<keyof typeof orderOptions>("holders");
  if (!data) return <Loading error={error} />;
  const keyword = search.trim().toLowerCase();
  const rows = data.titles
    .map((row) => ({ ...row, info: findAchievement(row.id) }))
    .filter(
      ({ info }) =>
        (!category || category === info.category) &&
        (t(info.title) + " " + t(info.condition)).toLowerCase().includes(keyword),
    )
    .sort((a, b) => (order === "rare" ? a.holders - b.holders : b[order] - a[order]));

  return (
    <section className={s.card}>
      <div className={s.toolbar}>
        <div className={s.search}>
          <input
            type="search"
            aria-label={t("칭호 또는 달성 조건")}
            placeholder={t("칭호 또는 달성 조건")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Search size={17} />
        </div>
        <select
          value={category}
          aria-label={t("도전과제 분류")}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">{t("전체 분류")}</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {t(item)}
            </option>
          ))}
        </select>
        <select
          value={order}
          aria-label={t("도전과제 정렬")}
          onChange={(event) => setOrder(event.target.value as keyof typeof orderOptions)}
        >
          {Object.entries(orderOptions).map(([id, label]) => (
            <option key={id} value={id}>
              {t(label)}
            </option>
          ))}
        </select>
      </div>
      <p className={s.footnote}>
        {t("전체 프로필 {count}명 기준", { count: data.profiles })} ·{" "}
        {t("장착률은 보유자 중 현재 장착한 비율이에요.")}
      </p>
      <div className={s.titleHead}>
        <span>{t("칭호 · {count}개", { count: rows.length })}</span>
        <span>{t("보유율")}</span>
        <span>{t("보유자")}</span>
        <span>{t("장착")}</span>
        <span>{t("{days}일간 획득", { days: period })}</span>
      </div>
      {!rows.length && <p className={s.message}>{t("조건에 맞는 칭호가 없어요.")}</p>}
      {rows.map(({ id, holders, equipped, recent, info }) => {
        const Icon = info.effect === "gold" ? Crown : Medal;
        return (
          <div className={s.titleRow} key={id}>
            <div className={s.titleName}>
              <span style={{ color: info.color }}>
                {info.id === "first-seat" ? <Trophy size={20} /> : <Icon size={21} />}
              </span>
              <div>
                <strong>{t(info.title)}</strong>
                <small>{t(info.condition)}</small>
              </div>
            </div>
            <div>
              {percent(holders, data.profiles)}
              <small className={s.mobileCount}>{t("{count}명", { count: holders })}</small>
              <div className={s.bar}>
                <i style={{ width: (data.profiles ? (100 * holders) / data.profiles : 0) + "%" }} />
              </div>
            </div>
            <span>{t("{count}명", { count: holders })}</span>
            <span>
              {t("{count}명", { count: equipped })} <small>({percent(equipped, holders)})</small>
            </span>
            <span>
              <small className={s.recentTitle}>{t("기간 내 획득")} </small>+{count(recent)}
            </span>
          </div>
        );
      })}
    </section>
  );
}
