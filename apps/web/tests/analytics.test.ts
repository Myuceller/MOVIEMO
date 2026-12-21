import assert from "node:assert/strict";
import test from "node:test";
import { filterAnalyticsEvent, getAnalyticsScreen, readPostHogConfig } from "../src/lib/analytics/policy";

const origin = "https://example.org";
const host = "https://us.i.posthog.com";
const anonymousIdentity = { token: "phc_test", distinctId: "anonymous-test-id" };
const event = {
  uuid: "test",
  event: "record_saved",
  properties: {
    token: "private-token",
    distinct_id: "private-account-id",
    email: "private@example.invalid",
    name: "private-name",
    user_id: "private-user-id",
    movie_id: "private-movie-id",
    list_id: "private-list-id",
    group_id: "private-group-id",
    rating: "private-rating",
    query: "private-search",
    error_message: "private-error-message",
    error_stack: "private-error-stack",
    $device_type: "Desktop",
    $current_url: origin + "/app?guestDraft=private",
    $referrer: origin + "/films?query=private",
    review: "private",
  },
  $set: { email: "private@example.invalid" },
  $set_once: { name: "private" },
};

test("analytics requires a project token and a known regional ingestion endpoint", () => {
  assert.equal(readPostHogConfig(), null);
  assert.equal(readPostHogConfig("phx_secret", host), null);
  assert.equal(readPostHogConfig("phc_test", "https://example.org"), null);
  assert.deepEqual(readPostHogConfig("phc_test", host), { token: "phc_test", host });
});

test("only allowlisted events and normalized screens leave the app", () => {
  const screen = getAnalyticsScreen(new URL(origin + "/app?guestDraft=private#friends/groups/private"));
  assert.equal(screen, "friends");
  const filtered = filterAnalyticsEvent(event, screen, origin, anonymousIdentity);
  assert.equal(filtered?.event, "record_saved");
  assert.deepEqual(filtered?.properties, {
    token: "phc_test",
    distinct_id: "anonymous-test-id",
    $process_person_profile: false,
    $geoip_disable: true,
    environment: "web",
    screen: "friends",
    $device_type: "Desktop",
  });
  assert.doesNotMatch(JSON.stringify(filtered), /private/);
  for (const blockedEvent of ["$autocapture", "$identify", "$set", "user_logged_in", "film_logged", "tier_list_saved"]) {
    assert.equal(filterAnalyticsEvent({ ...event, event: blockedEvent }, screen, origin, anonymousIdentity), null);
  }
  assert.equal(filterAnalyticsEvent(event, getAnalyticsScreen(new URL(origin + "/auth/callback")), origin, anonymousIdentity), null);
});

test("merged feature events transmit counts without account, film, list or error details", () => {
  for (const name of [
    "watchlist_removed", "film_list_created", "film_list_updated", "film_list_deleted", "film_list_link_copied",
    "tier_list_updated", "tier_list_deleted", "tier_list_link_copied", "friendship_action_taken",
    "group_action_submitted", "application_error",
  ]) {
    const filtered = filterAnalyticsEvent({ ...event, event: name }, "collection", origin, anonymousIdentity);
    assert.equal(filtered?.event, name);
    assert.equal(filtered?.properties.distinct_id, anonymousIdentity.distinctId);
    assert.doesNotMatch(JSON.stringify(filtered), /private/);
  }
  assert.equal(filterAnalyticsEvent({ ...event, event: "application_error" }, null, origin, anonymousIdentity), null);
});

test("heatmaps only include public landing clicks, never movement, input or private pages", () => {
  const click = { type: "click", x: 10, y: 20, target_fixed: false };
  const heatmap = {
    ...event,
    event: "$$heatmap",
    properties: { ...event.properties, $heatmap_data: {
      [origin + "/"]: [{ ...click, text: "private" }, { ...click, type: "mousemove" }],
      [origin + "/app"]: [click],
    } },
  };
  assert.equal(getAnalyticsScreen(new URL(origin + "/?query=private")), null);
  assert.equal(filterAnalyticsEvent(heatmap, "discover", origin, anonymousIdentity), null);
  const filtered = filterAnalyticsEvent(heatmap, "landing", origin, anonymousIdentity);
  assert.deepEqual(filtered?.properties.$heatmap_data, { [origin + "/"]: [click] });
  assert.doesNotMatch(JSON.stringify(filtered), /private/);
});

test("analytics distinguishes local test traffic and ignores authentication and personal paths", () => {
  const localOrigin = "http://127.0.0.1:3217";
  assert.equal(filterAnalyticsEvent(event, "discover", localOrigin, anonymousIdentity)?.properties.environment, "local");
  assert.equal(filterAnalyticsEvent(event, "discover", origin, anonymousIdentity)?.properties.environment, "web");
  for (const path of ["/login", "/settings", "/auth/reset-password", "/films?query=secret", "/#collection"]) {
    assert.equal(getAnalyticsScreen(new URL(origin + path)), null);
  }
  assert.equal(getAnalyticsScreen(new URL(origin + "/app?guestDraft=secret#collection")), "collection");
});

test("statistics stay disabled until opt-in, after revocation and when storage is blocked", async () => {
  const originalToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const originalHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const entries = new Map<string, string>();
  const browser = Object.assign(new EventTarget(), {
    localStorage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    },
  });
  try {
    process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN = "phc_test";
    process.env.NEXT_PUBLIC_POSTHOG_HOST = host;
    Object.defineProperty(globalThis, "window", { value: browser, configurable: true });
    const { hasAnalyticsConsent, setAnalyticsConsent } = await import("../src/lib/analytics/consent");
    assert.equal(hasAnalyticsConsent(), false);
    const previousKey = "scenelog:analytics:v1:phc_test";
    const currentKey = "moviemo:analytics:v1:phc_test";
    entries.set(previousKey, "allowed");
    assert.equal(hasAnalyticsConsent(), true);
    assert.equal(setAnalyticsConsent(false), true);
    assert.equal(entries.has(previousKey), false);
    assert.equal(entries.get(currentKey), "denied");
    entries.set(previousKey, "allowed");
    assert.equal(hasAnalyticsConsent(), false);
    assert.equal(setAnalyticsConsent(true), true);
    assert.equal(hasAnalyticsConsent(), true);
    entries.set(previousKey, "denied");
    assert.equal(hasAnalyticsConsent(), false);
    assert.equal(setAnalyticsConsent(false), true);
    assert.equal(hasAnalyticsConsent(), false);
    setAnalyticsConsent(true);
    browser.localStorage.setItem = () => { throw new Error("Storage unavailable"); };
    assert.equal(setAnalyticsConsent(false), false);
    assert.equal(hasAnalyticsConsent(), false);
    assert.equal(entries.has(previousKey), false);
    assert.equal(entries.has(currentKey), false);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (originalToken === undefined) delete process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
    else process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN = originalToken;
    if (originalHost === undefined) delete process.env.NEXT_PUBLIC_POSTHOG_HOST;
    else process.env.NEXT_PUBLIC_POSTHOG_HOST = originalHost;
  }
});
