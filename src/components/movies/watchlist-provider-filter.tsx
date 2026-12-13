"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { requestKoreanWatchServices } from "@/lib/api/watch-providers";
import { getSupabaseClient } from "@/lib/supabase/client";
import { WATCH_SERVICES_METADATA_KEY } from "@/lib/watch-providers";
import { WATCHMODE_ATTRIBUTION_URL, type WatchService } from "@/types/watch-providers";
import styles from "./watch-providers.module.css";

function WatchServicePicker({
  userId, subscribedIds, onClose,
}: {
  userId: string;
  subscribedIds: number[];
  onClose: () => void;
}) {
  const [services, setServices] = useState<WatchService[] | null>(null);
  const [draftIds, setDraftIds] = useState(() => new Set(subscribedIds));
  const [error, setError] = useState("");
  const [isSaving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const savingRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    requestKoreanWatchServices(controller.signal)
      .then((services) => {
        if (!controller.signal.aborted) {
          setServices(services);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(error instanceof Error ? error.message : "OTT 목록을 불러오지 못했어요.");
        }
      });
    return () => controller.abort();
  }, [attempt]);

  function toggleService(serviceId: number, isChecked: boolean) {
    setDraftIds((current) => {
      const next = new Set(current);
      if (isChecked) {
        next.add(serviceId);
      } else {
        next.delete(serviceId);
      }
      return next;
    });
  }

  async function saveSubscriptions() {
    if (savingRef.current || !services) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const client = getSupabaseClient();
      const { data } = await client.auth.getSession();
      if (data.session?.user.id !== userId) {
        throw new Error("다시 로그인해 주세요.");
      }
      const result = await client.auth.updateUser({
        data: { [WATCH_SERVICES_METADATA_KEY]: [...draftIds] },
      });
      if (result.error) {
        throw new Error("구독 OTT를 저장하지 못했어요. 다시 시도해 주세요.");
      }
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "구독 OTT를 저장하지 못했어요.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const currentServiceIds = new Set(services?.map((service) => service.id));
  const retiredServices = subscribedIds
    .filter((id) => !currentServiceIds.has(id))
    .map((id) => ({ id, name: `목록에서 빠진 서비스 (${id})`, logoUrl: null }));

  return (
    <fieldset className={styles.editor} disabled={isSaving}>
      <legend>구독 중인 서비스</legend>
      {!services && !error && <p role="status">국내 OTT 목록을 불러오는 중이에요.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!services && error && (
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            setError("");
            setAttempt((previous) => previous + 1);
          }}
        >
          다시 불러오기
        </button>
      )}
      {services && (
        <>
          <div className={styles.services}>
            {[...services, ...retiredServices].map((service) => (
              <label className={styles.service} key={service.id}>
                <input
                  type="checkbox"
                  checked={draftIds.has(service.id)}
                  onChange={(event) => toggleService(service.id, event.target.checked)}
                />
                {service.logoUrl && <Image src={service.logoUrl} width={18} height={18} alt="" />}
                {service.name}
              </label>
            ))}
          </div>
          <div className={styles.controls}>
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              onClick={() => void saveSubscriptions()}
            >
              {isSaving ? "저장 중…" : "구독 OTT 저장"}
            </button>
            <button type="button" className={styles.button} onClick={onClose}>취소</button>
          </div>
        </>
      )}
    </fieldset>
  );
}

export function WatchlistProviderFilter({
  userId,
  subscribedIds,
  isApplied,
  onToggle,
  totalCount,
  checkedCount,
  failedCount,
  usesWatchmode,
  retry,
}: {
  userId: string;
  subscribedIds: number[];
  isApplied: boolean;
  onToggle: () => void;
  totalCount: number;
  checkedCount: number;
  failedCount: number;
  usesWatchmode: boolean;
  retry: () => void;
}) {
  const [isEditing, setEditing] = useState(false);
  const isChecking = isApplied && checkedCount < totalCount;

  function handleFilterClick() {
    if (!subscribedIds.length) {
      setEditing(true);
      return;
    }
    onToggle();
  }

  return (
    <section className={styles.filter} aria-label="보고 싶은 영화 OTT 필터">
      <div className={styles.controls}>
        <button
          type="button"
          aria-pressed={isApplied}
          className={styles.button}
          onClick={handleFilterClick}
        >
          내 구독 OTT만
        </button>
        <button
          type="button"
          aria-expanded={isEditing}
          className={styles.button}
          onClick={() => setEditing((previous) => !previous)}
        >
          구독 OTT 설정{subscribedIds.length ? ` · ${subscribedIds.length}개` : ""}
        </button>
      </div>
      {isEditing && (
        <WatchServicePicker
          userId={userId}
          subscribedIds={subscribedIds}
          onClose={() => setEditing(false)}
        />
      )}
      {isChecking && <p role="status">국내 시청처 확인 중 · {checkedCount}/{totalCount}편</p>}
      {isApplied && !isChecking && failedCount > 0 && (
        <p role="status">시청처를 확인하지 못한 영화가 {failedCount}편 있어요.</p>
      )}
      {isApplied && !isChecking && totalCount > 0 && (
        <div className={styles.meta}>
          <a href="https://www.justwatch.com/kr" target="_blank" rel="noreferrer">제공 JustWatch</a>
          {usesWatchmode && (
            <a href={WATCHMODE_ATTRIBUTION_URL} target="_blank" rel="noreferrer">Watchmode</a>
          )}
          {failedCount > 0 && (
            <button type="button" className={styles.button} onClick={retry}>다시 확인</button>
          )}
        </div>
      )}
    </section>
  );
}
