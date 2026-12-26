"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { parseGroupLocation, readLocationHash, subscribeToLocation, type GroupSection } from "@/lib/group-navigation";

type GroupShareEntry = { groupId: string; shareId: string; listScrollY: number };

function readGroupShare(groupId: string | null): GroupShareEntry | null {
  if (!groupId || typeof window === "undefined") return null;
  const location = parseGroupLocation(readLocationHash());
  const entry = window.history.state?.moviemoGroupShare;
  if (location?.groupId !== groupId || location.section !== "lists" || entry?.groupId !== groupId) return null;
  if (typeof entry.shareId !== "string" || !Number.isFinite(entry.listScrollY)) return null;
  return entry;
}

export function useGroupShareHistory(groupId: string | null, section: GroupSection) {
  const [openedShare, setOpenedShare] = useState(() => readGroupShare(groupId));
  const previousShareRef = useRef(openedShare);

  useEffect(() => subscribeToLocation(() => {
    const entry = readGroupShare(groupId);
    // Closing a movie dialog can return to the same share.
    setOpenedShare(current => current?.shareId === entry?.shareId ? current : entry);
  }), [groupId]);

  useLayoutEffect(() => {
    const previousShare = previousShareRef.current;
    previousShareRef.current = openedShare;
    if (section !== "lists" || openedShare || !previousShare) return;
    // The list buttons need to be back in the DOM before we restore the reader's place.
    window.scrollTo({ top: previousShare.listScrollY, behavior: "instant" });
    document.getElementById(`group-share-${previousShare.shareId}`)?.focus({ preventScroll: true });
  }, [openedShare, section]);

  function openShare(shareId: string) {
    if (!groupId || section !== "lists" || openedShare) return;
    const entry = { groupId, shareId, listScrollY: window.scrollY };
    // Keep the group's URL and store only the reference. Forward must recheck access.
    window.history.pushState({ moviemoGroupShare: entry }, "");
    setOpenedShare(entry);
  }

  function closeShare() {
    if (readGroupShare(groupId)) window.history.back();
    else setOpenedShare(null);
  }

  return { openedShareId: openedShare?.shareId, openShare, closeShare };
}
