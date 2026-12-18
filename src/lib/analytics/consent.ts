"use client";

import { useSyncExternalStore } from "react";
import { readPostHogConfig } from "./policy";

export const postHogConfig = readPostHogConfig(
  process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim(),
  process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim(),
);
export const isAnalyticsConfigured = postHogConfig !== null;
const consentKey = `scenelog:analytics:v1:${postHogConfig?.token}`;
const consentChanged = "scenelog:analytics-consent-changed";
let blocked = false;

export function hasAnalyticsConsent() {
  if (!isAnalyticsConfigured || blocked || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(consentKey) === "allowed";
  } catch {
    return false;
  }
}

export function setAnalyticsConsent(enabled: boolean) {
  if (!isAnalyticsConfigured) return false;
  try {
    window.localStorage.setItem(consentKey, enabled ? "allowed" : "denied");
    blocked = false;
  } catch {
    blocked = true;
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
