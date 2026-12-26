import { getSupabaseClient } from '@/lib/supabase/client';

export class TierListRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function requestTierLists<T>(userId: string | null, path = '', options?: {
  method: 'POST' | 'PUT' | 'DELETE';
  body: unknown;
}, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (userId) {
    const {
      data,
      error
    } = await getSupabaseClient().auth.getSession();
    if (error || data.session?.user.id !== userId) throw new Error('다시 로그인해 주세요.');
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  if (options) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/tier-lists${path}`, {
    method: options?.method ?? 'GET',
    headers,
    cache: 'no-store',
    signal,
    ...(options ? {
      body: JSON.stringify(options.body)
    } : {})
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new TierListRequestError(response.status, payload?.error?.message ?? "티어리스트 요청에 실패했어요.");
  }
  return payload;
}
