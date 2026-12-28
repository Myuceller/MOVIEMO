"use client";

import { useEffect } from "react";
import { appearanceStorageKey, parseAppearanceMode, type AppearanceMode } from "@/lib/appearance";

const appearanceChanged = "moviemo:appearance-changed";

export function applyAppearance(appearance: AppearanceMode) {
  if (document.documentElement.dataset.theme === appearance) return;
  document.documentElement.dataset.theme = appearance;
  window.dispatchEvent(new Event(appearanceChanged));
}

export function subscribeAppearance(listener: () => void) {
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
