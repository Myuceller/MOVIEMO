"use client";
import { useEffect } from "react";
export function LegacyEntry() {
  useEffect(() => {
    // Preserve bookmarked hash routes from before the public home was added.
    if (/^#(discover|diary|collection|themes|friends|print)$/.test(location.hash)) location.replace(`/app${location.hash}`);
  }, []);
  return null;
}
