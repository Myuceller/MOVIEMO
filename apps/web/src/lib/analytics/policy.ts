import type { CaptureResult } from "posthog-js";
import { isFriendsLocation } from "@/lib/group-navigation";

export function readPostHogConfig(token?: string, host?: string) {
  if (!token || !/^phc_[a-zA-Z0-9_-]+$/.test(token)) return null;
  if (host !== "https://us.i.posthog.com" && host !== "https://eu.i.posthog.com") return null;
  return { token, host };
}

const featureEvents = [
  "movie_search_completed",
  "movie_detail_opened",
  "watchlist_added",
  "watchlist_removed",
  "record_saved",
  "film_list_created",
  "film_list_updated",
  "film_list_deleted",
  "film_list_link_copied",
  "tier_list_created",
  "tier_list_updated",
  "tier_list_deleted",
  "tier_list_link_copied",
  "friendship_action_taken",
  "group_action_submitted",
  "glasses_clicked",
  "taste_deck_opened",
  "taste_card_selected",
  "application_error",
] as const;

export type FeatureEvent = typeof featureEvents[number];

const workspaceTabs = ["discover", "diary", "collection", "themes", "friends", "print"] as const;

export function getAnalyticsScreen(location: Pick<Location, "pathname" | "search" | "hash">) {
  if (location.pathname === "/" && !location.search && !location.hash) return "landing";
  if (location.pathname !== "/app") return null;
  if (isFriendsLocation(location.hash)) return "friends";
  return workspaceTabs.find(tab => location.hash === `#${tab}`) ?? "discover";
}

export type AnalyticsScreen = NonNullable<ReturnType<typeof getAnalyticsScreen>>;

interface AnonymousAnalyticsIdentity {
  token: string;
  distinctId: string;
}

function getLandingClicks(data: unknown, landingUrl: string) {
  if (!data || typeof data !== "object") return [];
  const points: unknown = Reflect.get(data, landingUrl);
  if (!Array.isArray(points)) return [];
  return points.flatMap(point => {
    if (point?.type !== "click" || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return [];
    return [{ type: "click", x: point.x, y: point.y, target_fixed: point.target_fixed === true }];
  });
}

// Rebuild the payload. The SDK normally includes URLs, referrers and profile metadata.
export function filterAnalyticsEvent(
  event: CaptureResult,
  screen: AnalyticsScreen | null,
  origin: string,
  identity: AnonymousAnalyticsIdentity,
): CaptureResult | null {
  if (!screen) return null;
  const { $device_type, $viewport_width, $viewport_height } = event.properties;
  const properties: CaptureResult["properties"] = {
    token: identity.token,
    distinct_id: identity.distinctId,
    $process_person_profile: false,
    $geoip_disable: true,
    environment: /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ? "local" : "web",
    screen,
  };
  if (["Desktop", "Mobile", "Tablet"].includes($device_type)) {
    properties.$device_type = $device_type;
  }
  if (event.event === "$$heatmap") {
    if (screen !== "landing") return null;
    const landingUrl = `${origin}/`;
    const clicks = getLandingClicks(event.properties.$heatmap_data, landingUrl);
    if (!clicks.length) return null;
    properties.$heatmap_data = { [landingUrl]: clicks };
    if (Number.isFinite($viewport_width)) properties.$viewport_width = $viewport_width;
    if (Number.isFinite($viewport_height)) properties.$viewport_height = $viewport_height;
  } else if (event.event !== "screen_viewed" && !featureEvents.some(name => name === event.event)) {
    return null;
  }
  return { uuid: event.uuid, event: event.event, properties, timestamp: event.timestamp };
}
