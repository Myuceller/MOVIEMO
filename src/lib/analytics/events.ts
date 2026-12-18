"use client";

import type { PostHog } from "posthog-js/dist/module.slim.no-external";
import { hasAnalyticsConsent } from "./consent";
import { getAnalyticsScreen, type AnalyticsScreen, type FeatureEvent } from "./policy";

let client: PostHog | undefined;
let loading: Promise<PostHog | undefined> | undefined;
let currentScreen: AnalyticsScreen | null = null;

async function capture(event: FeatureEvent | "screen_viewed" | "$$heatmap", properties?: object) {
  if (!hasAnalyticsConsent()) return;
  const screen = getAnalyticsScreen(window.location);
  if (!screen) return;
  try {
    if (!client) {
      // Share the first import, including clicks that arrive while it is loading.
      const pending = loading ??= import("./posthog").then(module => module.startAnalytics());
      const loaded = await pending;
      if (pending !== loading || !hasAnalyticsConsent() || !loaded) return;
      client = loaded;
      if (screen !== getAnalyticsScreen(window.location)) return;
    }
    client.capture(event, properties);
  } catch {
    // A blocked script or SDK error must never interrupt saving a film or opening a card.
    if (!client) loading = undefined;
  }
}

export function trackFeature(event: FeatureEvent) {
  if (typeof window !== "undefined" && window.location.pathname === "/app") void capture(event);
}

export function trackApplicationError() {
  void capture("application_error");
}

function handleLandingClick(event: MouseEvent) {
  if (!event.isTrusted || event.detail === 0 || !(event.target instanceof Element)) return;
  if (event.target.closest("[data-analytics-preferences], dialog, input, textarea, [contenteditable]")) return;
  if (getAnalyticsScreen(window.location) !== "landing") return;

  // Use the SDK's click point format without registering its mousemove or DOM autocapture listeners.
  const point = { type: "click", x: event.pageX, y: event.pageY, target_fixed: false };
  void capture("$$heatmap", { $heatmap_data: { [window.location.origin + "/"]: [point] } });
}

export function syncAnalytics() {
  const enabled = hasAnalyticsConsent();
  const screen = enabled ? getAnalyticsScreen(window.location) : null;
  if (!enabled) {
    loading = undefined;
    const previousClient = client;
    client = undefined;
    try {
      previousClient?.reset(true);
      previousClient?.opt_out_capturing();
    } catch {
      // Both capture and before_send still require the browser's saved consent.
    }
  }
  if (screen === currentScreen) return;
  currentScreen = screen;
  document.removeEventListener("click", handleLandingClick, true);
  if (screen === "landing") document.addEventListener("click", handleLandingClick, true);
  if (screen) void capture("screen_viewed");
}
