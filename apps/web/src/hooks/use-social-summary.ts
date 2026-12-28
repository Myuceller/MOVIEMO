"use client";

import { useEffect, useState } from "react";
import { requestSocial, SOCIAL_UPDATED } from "@/lib/api/social";
import { isFriendsLocation, readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import type { SocialSummary } from "@moviemo/types";

const emptySummary: SocialSummary = { incomingRequests: 0, incomingGroupInvitations: 0 };

export function useSocialSummary(userId?: string) {
  const [result, setResult] = useState<{ userId: string; summary: SocialSummary } | null>(null);
  useEffect(() => {
    if (!userId) return;
    const accountId = userId;
    let active = true;
    let pending: AbortController | undefined;
    function refresh() {
      if (document.visibilityState === "hidden") return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void requestSocial<SocialSummary>(accountId, "tab=summary", undefined, controller.signal).then(summary => {
        if (!active || controller.signal.aborted) return;
        const { incomingRequests, incomingGroupInvitations = 0 } = summary;
        setResult(previous => {
          if (previous?.userId === accountId && previous.summary.incomingRequests === incomingRequests &&
            previous.summary.incomingGroupInvitations === incomingGroupInvitations) return previous;
          return { userId: accountId, summary: { incomingRequests, incomingGroupInvitations } };
        });
      }).catch(() => {
        if (!active || controller.signal.aborted) return;
        // Settle the first load on failure. A later refresh failure keeps the last known counts.
        setResult(previous => previous?.userId === accountId
          ? previous
          : { userId: accountId, summary: emptySummary });
      });
    }
    function updated(event: Event) {
      if ((event as CustomEvent<{ userId: string }>).detail?.userId === userId) refresh();
    }
    let wasOnFriends = isFriendsLocation(readLocationHash());
    const unsubscribeLocation = subscribeToLocation(() => {
      const isOnFriends = isFriendsLocation(readLocationHash());
      if (isOnFriends && !wasOnFriends) refresh();
      wasOnFriends = isOnFriends;
    });
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener(SOCIAL_UPDATED, updated);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false; pending?.abort(); window.clearInterval(timer);
      unsubscribeLocation();
      window.removeEventListener(SOCIAL_UPDATED, updated);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [userId]);
  const summary = result && result.userId === userId ? result.summary : null;
  return { ...(summary ?? emptySummary), isSummaryPending: Boolean(userId && !summary) };
}
