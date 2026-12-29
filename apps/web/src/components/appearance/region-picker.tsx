"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Globe2 } from "lucide-react";
import { setClientRegion, useI18n } from "@moviemo/i18n/client";
import { getRegionName, getRegionOptions, isRegionCode, regionCookieName, resolveRegion } from "@moviemo/i18n/region";
import styles from "./region-picker.module.css";

interface RegionSelection {
  preference: string;
  detectedRegion: string;
  selectRegion: (country: string) => void;
}

const RegionContext = createContext<RegionSelection | null>(null);

interface RegionSettingsProps {
  initialPreference: string;
  detectedRegion: string;
  children: ReactNode;
}

export function RegionSettings({ initialPreference, detectedRegion, children }: RegionSettingsProps) {
  const router = useRouter();
  const [preference, setPreference] = useState(initialPreference);

  function selectRegion(country: string) {
    if (country !== "auto" && !isRegionCode(country)) return;
    const lifetime = country === "auto" ? 0 : 31536000;
    document.cookie = `${regionCookieName}=${country}; Path=/; Max-Age=${lifetime}; SameSite=Lax`;
    setPreference(country);
    setClientRegion(resolveRegion(country, detectedRegion));
    router.refresh();
  }

  return (
    <RegionContext.Provider value={{ preference, detectedRegion, selectRegion }}>
      {children}
    </RegionContext.Provider>
  );
}

export function RegionPicker() {
  const settings = useContext(RegionContext);
  const { locale, t } = useI18n();
  const options = useMemo(() => getRegionOptions(locale), [locale]);
  if (!settings) return null;
  const detectedName = getRegionName(settings.detectedRegion, locale);
  return (
    <label className={styles.picker}>
      <Globe2 size={15} aria-hidden="true" />
      <select
        aria-label={t("시청 국가/지역")}
        value={settings.preference}
        onChange={event => settings.selectRegion(event.target.value)}
      >
        <option value="auto">{t("자동 · {country}", { country: detectedName })}</option>
        {options.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
      </select>
    </label>
  );
}
