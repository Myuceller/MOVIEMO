"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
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

export function AppearancePicker() {
  const appearance = useSyncExternalStore(subscribeAppearance, readAppearance, () => defaultAppearance);
  const groupId = useId();

  return (
    <div className={styles.picker} data-appearance-picker>
      <span id={groupId}>화면 모드</span>
      <div className={styles.choices} role="radiogroup" aria-labelledby={groupId}>
        {appearanceOptions.map(({ value, label, icon: Icon }) => (
          <label key={value} className={styles.choice}>
            <input
              type="radio"
              name={groupId}
              value={value}
              checked={appearance === value}
              onChange={() => saveAppearance(value)}
            />
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
