"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useAnalyticsConsent } from "@/lib/analytics/consent";
import { syncAnalytics } from "@/lib/analytics/events";
import { subscribeToLocation } from "@/lib/group-navigation";

export function AnalyticsController() {
  const enabled = useAnalyticsConsent();
  const pathname = usePathname();

  useEffect(() => {
    syncAnalytics();
    if (enabled) return subscribeToLocation(syncAnalytics);
  }, [enabled, pathname]);

  return null;
}
