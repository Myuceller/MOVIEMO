"use client";
import { useI18n } from "@moviemo/i18n/client";
import { defineMessage } from "@moviemo/i18n";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  ChartColumn,
  ChevronRight,
  LayoutDashboard,
  RefreshCw,
  Trophy,
  UsersRound,
} from "lucide-react";
import { useSupabaseUser } from "@/hooks/use-supabase-user";
import { loginHref } from "@/lib/supabase/auth-return-path";
import type { Period, UserFilter } from "@/types/admin";
import { AdminContext } from "./admin-data";
import { OverviewPanel } from "./overview";
import { Directory, UserDialog, parseUserFilter } from "./directory";
import { Titles } from "./titles";
import s from "./admin.module.css";

const panels = [
  { id: "dashboard", label: defineMessage("대시보드"), icon: LayoutDashboard },
  { id: "users", label: defineMessage("유저 관리"), icon: UsersRound },
  { id: "statistics", label: defineMessage("통계"), icon: ChartColumn },
  { id: "achievements", label: defineMessage("도전과제"), icon: Trophy },
] as const;
type Panel = (typeof panels)[number]["id"];
const periods: Period[] = [7, 30, 90];

function Brand() {
  const { t } = useI18n();
  return (
    <span className={s.brand}>
      <span className={s.logo} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      {t("무비모")} <small>ADMIN</small>
    </span>
  );
}

function Gate({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <main id="main" className={s.gate}>
      <div>
        <Brand />
        <h1>{t("무비모 운영 관리")}</h1>
        {children}
      </div>
    </main>
  );
}

export function AdminSession() {
  const { t } = useI18n();
  const { user, loading, error } = useSupabaseUser();
  if (loading)
    return (
      <Gate>
        <p role="status">{t("계정을 확인하고 있어요.")}</p>
      </Gate>
    );
  if (!user)
    return (
      <Gate>
        <p>{error || t("관리자로 등록된 계정으로 로그인해 주세요.")}</p>
        <Link href={loginHref("/admin")}>
          {t("로그인하기")} <ChevronRight size={17} />
        </Link>
      </Gate>
    );
  return <Workspace key={user.id} userId={user.id} />;
}

function Workspace({ userId }: { userId: string }) {
  const { t } = useI18n();
  const [panel, setPanel] = useState<Panel>("dashboard");
  const [userFilter, setUserFilter] = useState<UserFilter>("all");
  const [period, setPeriod] = useState<Period>(30);
  const [revision, setRevision] = useState(0);
  const [access, setAccess] = useState<"pending" | "allowed" | "denied">("pending");
  const [selected, setSelected] = useState("");
  const deny = useCallback(() => setAccess("denied"), []);
  const allow = useCallback(() => setAccess((current) => (current === "pending" ? "allowed" : current)), []);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const title = panels.find((item) => item.id === panel)!.label;

  useEffect(() => {
    function navigate() {
      const [destination, filter] = location.hash.slice(1).split("/");
      const current = panels.find((item) => item.id === destination);
      setUserFilter(parseUserFilter(filter));
      setPanel(current?.id ?? "dashboard");
      setSelected("");
      window.scrollTo(0, 0);
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload();
    }
    navigate();
    window.addEventListener("hashchange", navigate);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  if (access === "denied")
    return (
      <Gate>
        <p role="alert">{t("관리자 권한이 없거나 세션이 만료됐어요.")}</p>
        <Link href="/app">{t("무비모로 돌아가기")}</Link>
      </Gate>
    );
  return (
    <AdminContext.Provider value={{ userId, revision, refresh, deny, allow }}>
      <div className={s.workspace} data-pending={access === "pending"}>
        <aside className={s.sidebar}>
          <Brand />
          <nav aria-label={t("운영 메뉴")}>
            {panels.map(({ id, label, icon: Icon }) => (
              <a key={id} href={"#" + id} aria-current={panel === id ? "page" : undefined}>
                <Icon size={19} />
                {t(label)}
              </a>
            ))}
          </nav>
          <Link className={s.exit} href="/app">
            {t("무비모로 이동")} <ArrowUpRight size={17} />
          </Link>
        </aside>
        <main id="main" className={s.main}>
          <div className={s.body}>
            <div className={s.heading}>
              <h1>{t(title)}</h1>
              <button
                className={s.refresh}
                onClick={refresh}
                aria-label={t("새로고침")}
                title={t("새로고침")}
              >
                <RefreshCw size={16} />
              </button>
              {panel !== "users" && (
                <div className={s.segment} role="group" aria-label={t("집계 기간")}>
                  {periods.map((days) => (
                    <button key={days} aria-pressed={days === period} onClick={() => setPeriod(days)}>
                      {t("최근 {days}일", { days })}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {panel === "users" && (
              <Directory
                onSelect={setSelected}
                routeFilter={{ value: userFilter, onChange: setUserFilter }}
              />
            )}
            {panel === "achievements" && <Titles period={period} onSelect={setSelected} />}
            {(panel === "dashboard" || panel === "statistics") && (
              <OverviewPanel period={period} stats={panel === "statistics"} onSelect={setSelected} />
            )}
          </div>
          {selected && <UserDialog id={selected} onClose={() => setSelected("")} />}
        </main>
      </div>
    </AdminContext.Provider>
  );
}
