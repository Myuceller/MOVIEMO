"use client";

import { useId, useSyncExternalStore } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import {
  appearanceStorageKey,
  defaultAppearance,
  parseAppearanceMode,
  type AppearanceMode,
} from "@/lib/appearance";
import { applyAppearance, subscribeAppearance } from "./appearance-sync";
import styles from "./appearance-picker.module.css";

const appearanceOptions = [
  { value: "system", label: "시스템", icon: Monitor },
  { value: "light", label: "라이트", icon: Sun },
  { value: "dark", label: "다크", icon: Moon },
] as const;

function readAppearance(): AppearanceMode {
  return parseAppearanceMode(document.documentElement.dataset.theme);
}

function saveAppearance(appearance: AppearanceMode) {
  try {
    window.localStorage.setItem(appearanceStorageKey, appearance);
  } catch {
    // The selected appearance still works for this visit if storage is unavailable.
  }
  applyAppearance(appearance);
}

export function AppearancePicker() {
  const appearance = useSyncExternalStore(subscribeAppearance, readAppearance, () => defaultAppearance);
  const groupId = useId();

  return (
    <div className={styles.picker} data-appearance-picker>
      <span className="sr-only" id={groupId}>화면 모드</span>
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
            <span className={styles.preview} data-mode={value} aria-hidden="true">
              <span className={styles.window}>
                <span className={styles.banner} />
                <span className={styles.lines} />
              </span>
              <span className={styles.selected}><Check size={12} strokeWidth={3} /></span>
            </span>
            <span className={styles.label}><Icon size={15} aria-hidden="true" />{label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
