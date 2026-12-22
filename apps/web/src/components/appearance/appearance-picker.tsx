"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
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
  if (variant === "icon") return <AppearanceMenu appearance={appearance} />;
  return <AppearanceChoices appearance={appearance} />;
}

function AppearanceMenu({ appearance }: { appearance: AppearanceMode }) {
  const menuId = useId();
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [isMenuOpen, setMenuOpen] = useState(false);
  const selectedOption = appearanceOptions.find(option => option.value === appearance) ?? appearanceOptions[0];
  const CurrentIcon = selectedOption.icon;

  useEffect(() => {
    if (!isMenuOpen) return;

    menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();

    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [isMenuOpen]);

  function closeMenu() {
    triggerRef.current?.focus();
    setMenuOpen(false);
  }

  function handleSelectAppearance(mode: AppearanceMode) {
    saveAppearance(mode);
    closeMenu();
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      return;
    }
    if (event.key === "Tab") {
      closeMenu();
      return;
    }

    const menuItems = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
    const focusedIndex = menuItems.findIndex(item => item === document.activeElement);
    let nextIndex: number;
    switch (event.key) {
      case "ArrowUp":
        nextIndex = (focusedIndex - 1 + menuItems.length) % menuItems.length;
        break;
      case "ArrowDown":
        nextIndex = (focusedIndex + 1) % menuItems.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = menuItems.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    menuItems[nextIndex]?.focus();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setMenuOpen(true);
    }
  }

  return (
    <div
      ref={pickerRef}
      className={styles.picker}
      data-variant="icon"
      data-appearance-picker
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label={`화면 모드: ${selectedOption.label}`}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        aria-controls={isMenuOpen ? menuId : undefined}
        title="화면 모드"
        onClick={() => setMenuOpen(open => !open)}
        onKeyDown={handleTriggerKeyDown}
      >
        <CurrentIcon size={18} aria-hidden="true" />
      </button>
      {isMenuOpen && (
        <div ref={menuRef} id={menuId} className={styles.menu} role="menu" aria-label="화면 모드" onKeyDown={handleMenuKeyDown}>
          {appearanceOptions.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              tabIndex={-1}
              aria-checked={appearance === value}
              onClick={() => handleSelectAppearance(value)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
              {appearance === value && <Check className={styles.checkmark} size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AppearanceChoices({ appearance }: { appearance: AppearanceMode }) {
  const groupId = useId();

  return (
    <div className={styles.picker} data-variant="row" data-appearance-picker>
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
