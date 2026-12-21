"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import {
  appearanceStorageKey,
  defaultAppearance,
  parseAppearanceMode,
  type AppearanceMode,
} from "@/lib/appearance";
import styles from "./appearance-picker.module.css";

const appearanceChanged = "moviemo:appearance-changed";

const appearanceOptions = [
  { value: "system", label: "시스템", icon: Monitor },
  { value: "light", label: "라이트", icon: Sun },
  { value: "dark", label: "다크", icon: Moon },
] as const;

function readAppearance(): AppearanceMode {
  return parseAppearanceMode(document.documentElement.dataset.theme);
}

function applyAppearance(appearance: AppearanceMode) {
  if (document.documentElement.dataset.theme === appearance) return;
  document.documentElement.dataset.theme = appearance;
  window.dispatchEvent(new Event(appearanceChanged));
}

function saveAppearance(appearance: AppearanceMode) {
  try {
    window.localStorage.setItem(appearanceStorageKey, appearance);
  } catch {
    // The selected appearance still works for this visit if storage is unavailable.
  }
  applyAppearance(appearance);
}

function subscribeAppearance(listener: () => void) {
  window.addEventListener(appearanceChanged, listener);
  return () => window.removeEventListener(appearanceChanged, listener);
}

export function AppearanceSync() {
  useEffect(() => {
    try {
      applyAppearance(parseAppearanceMode(window.localStorage.getItem(appearanceStorageKey)));
    } catch {
      // Keep the appearance already initialized on the document.
    }

    function synchronizeAppearance(event: StorageEvent) {
      if (event.key !== appearanceStorageKey && event.key !== null) return;
      try {
        if (event.storageArea !== window.localStorage) return;
      } catch {
        return;
      }
      applyAppearance(parseAppearanceMode(event.newValue));
    }
    window.addEventListener("storage", synchronizeAppearance);
    return () => window.removeEventListener("storage", synchronizeAppearance);
  }, []);

  return null;
}

export function AppearancePicker({ variant = "row" }: { variant?: "row" | "icon" }) {
  const appearance = useSyncExternalStore(subscribeAppearance, readAppearance, () => defaultAppearance);
  const CurrentIcon = appearanceOptions.find(option => option.value === appearance)?.icon ?? Monitor;

  return (
    <label className={styles.picker} data-variant={variant} data-appearance-picker title={variant === "icon" ? "화면 모드" : undefined}>
      <CurrentIcon size={18} aria-hidden="true" />
      {variant === "row" && <span>화면 모드</span>}
      <select
        aria-label="화면 모드"
        value={appearance}
        onChange={event => saveAppearance(parseAppearanceMode(event.target.value))}
      >
        {appearanceOptions.map(option => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}
