import posthog from "posthog-js/dist/module.slim.no-external";
import { newId } from "@/lib/id";
import { hasAnalyticsConsent, postHogConfig } from "./consent";
import { filterAnalyticsEvent, getAnalyticsScreen } from "./policy";

let initialized = false;
let anonymousDistinctId = "";

export function startAnalytics() {
  if (!postHogConfig || !hasAnalyticsConsent()) return;
  // 동의가 다시 활성화되어도 이전 사용자나 SDK의 식별자를 재사용하지 않습니다.
  anonymousDistinctId = newId();
  const { token, host } = postHogConfig;
  if (!initialized) {
    posthog.init(token, {
      api_host: host,
      persistence: "memory",
      person_profiles: "never",
      save_referrer: false,
      save_campaign_params: false,
      ip: false,
      advanced_disable_flags: true,
      disable_external_dependency_loading: true,
      disable_session_recording: true,
      disableDeviceModel: true,
      disable_scroll_properties: true,
      disable_beacon: true,
      __preview_disable_xhr_credentials: true,
      autocapture: false,
      capture_heatmaps: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_performance: false,
      capture_exceptions: false,
      capture_dead_clicks: false,
      rageclick: false,
      request_batching: false,
      before_send: event => hasAnalyticsConsent()
        ? filterAnalyticsEvent(event, getAnalyticsScreen(window.location), window.location.origin, {
          token,
          distinctId: anonymousDistinctId,
        })
        : null,
    });
    initialized = true;
  }
  if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing({ captureEventName: false });
  return posthog;
}
