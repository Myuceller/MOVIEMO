"use client";

import { useEffect, useState, createContext, useContext } from "react";

export const AdminContext = createContext({
  userId: "",
  revision: 0,
  deny: () => {},
  allow: () => {},
  refresh: () => {},
});
export const count = (value: number) => value.toLocaleString("ko-KR");
export function percent(value: number, total: number) {
  if (!total || !value) return "0%";
  if (value / total < 0.001) return "<0.1%";
  return Number(((100 * value) / total).toFixed(1)) + "%";
}
export function dateLabel(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

class AccessDenied extends Error {}

export async function adminRequest<T>(
  userId: string,
  body: string,
  method = "POST",
  signal?: AbortSignal,
): Promise<T> {
  const { getSupabaseClient } = await import("@/lib/supabase/client");
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error || !data.session || data.session.user.id !== userId) throw new AccessDenied();
  const response = await fetch("/api/admin", {
    method,
    body,
    signal,
    cache: "no-store",
    headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
  });
  const result = await response.json();
  if (response.status === 401 || (response.status === 403 && result.error?.code !== "ADMIN_TARGET")) {
    throw new AccessDenied();
  }
  if (!response.ok) throw new Error(result.error?.message || "요청에 실패했습니다.");
  return result;
}

interface Result<T> {
  key: string;
  data?: T;
  error?: string;
}

export function useAdminQuery<T>(query: object) {
  const { revision, userId, deny, allow } = useContext(AdminContext);
  const body = JSON.stringify(query);
  const key = revision + "/" + body;
  const [result, setResult] = useState<Result<T>>();
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    adminRequest<T>(userId, body, "POST", signal)
      .then((data) => {
        if (signal.aborted) return;
        allow();
        setResult({ key, data });
      })
      .catch((error) => {
        if (signal.aborted) return;
        if (error instanceof AccessDenied) deny();
        else setResult({ key, error: "데이터를 불러오지 못했어요. 연결 상태를 확인해 주세요." });
      });
    return () => controller.abort();
  }, [key, body, userId, deny, allow]);
  return result?.key === key ? result : { key };
}

export function isDenied(error: unknown) {
  return error instanceof AccessDenied;
}
