"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { UsersRound } from "lucide-react";
import { fetchGroupPhoto } from "@/lib/api/groups";
import styles from "./groups-panel.module.css";

export function GroupPhoto({ userId, groupId, hasPhoto, revision = 0, previewUrl }: {
  userId: string;
  groupId?: string;
  hasPhoto: boolean;
  revision?: number;
  previewUrl?: string | null;
}) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!groupId || !hasPhoto) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    void fetchGroupPhoto({ userId, groupId, signal: controller.signal }).then((photo) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(photo);
      setPhotoUrl(objectUrl);
    }).catch(() => {});
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [userId, groupId, hasPhoto, revision]);
  const visibleUrl = previewUrl || (hasPhoto ? photoUrl : null);
  return <span className={styles.groupPhoto} aria-hidden="true">
    {visibleUrl ? <Image src={visibleUrl} width={96} height={96} unoptimized alt="" /> : <UsersRound size={24} />}
  </span>;
}
