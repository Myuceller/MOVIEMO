import { useI18n } from "@moviemo/i18n/client";
import { useContext, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { AdminContext } from "./admin-data";
import s from "./admin.module.css";

export function Loading({ error }: { error?: string }) {
  const { t } = useI18n();
  const { refresh } = useContext(AdminContext);
  if (error)
    return (
      <div className={s.message} role="alert">
        {t(error)}
        <button onClick={refresh}>{t("다시 시도")}</button>
      </div>
    );
  return (
    <div className={s.message} role="status">
      <LoaderCircle size={22} className={s.spin} /> {t("불러오는 중")}
    </div>
  );
}

export function Identity({ name, guest }: { name: string; guest: boolean }) {
  return (
    <span className={s.identity}>
      <span className={s.avatar} data-guest={guest}>
        {Array.from(name)[0]}
      </span>
      <span className={s.ellipsis}>{name}</span>
    </span>
  );
}

export function Metric({
  label,
  value,
  change,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  change?: ReactNode;
  detail: ReactNode;
  icon: ReactNode;
  tone: string;
}) {
  return (
    <article className={s.metric}>
      <span className={s.symbol} data-tone={tone}>
        {icon}
      </span>
      <span>{label}</span>
      <div className={s.metricValue}>
        <strong>{value}</strong>
        {change}
      </div>
      <small>{detail}</small>
    </article>
  );
}
