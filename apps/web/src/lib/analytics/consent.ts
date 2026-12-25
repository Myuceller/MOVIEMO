"use client";

import { useSyncExternalStore } from "react";
import { legacyStorageKey, removeStoredValue } from "../browser-storage";
import { readPostHogConfig } from "./policy";

export const postHogConfig = readPostHogConfig(
  process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim(),
  process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim(),
);
export const isAnalyticsConfigured = postHogConfig !== null;
const consentKey = `moviemo:analytics:v1:${postHogConfig?.token}`;
const previousConsentKey = legacyStorageKey(consentKey);
const consentChanged = "moviemo:analytics-consent-changed";
let blocked = false;

export function hasAnalyticsConsent() {
  if (!isAnalyticsConfigured || blocked || typeof window === "undefined") return false;
  try {
    const current = window.localStorage.getItem(consentKey);
    const previous = window.localStorage.getItem(previousConsentKey);
    // A revocation in another tab running the previous version still applies.
    if (previous === "denied") return false;
    return (current ?? previous) === "allowed";
  } catch {
    return false;
  }
}

export function setAnalyticsConsent(enabled: boolean) {
  if (!isAnalyticsConfigured) return false;
  try {
    const storage = window.localStorage;
    storage.setItem(consentKey, enabled ? "allowed" : "denied");
    storage.removeItem(previousConsentKey);
    blocked = false;
  } catch {
    blocked = true;
    if (!enabled) {
      try {
        // A full storage area may still permit removing the old opt-in.
        removeStoredValue(window.localStorage, consentKey);
      } catch {
        // Keep analytics blocked in this tab even when storage is inaccessible.
      }
    }
  }
  window.dispatchEvent(new Event(consentChanged));
  return !blocked;
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(consentChanged, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(consentChanged, listener);
  };
}

export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribe, hasAnalyticsConsent, () => false);
}
